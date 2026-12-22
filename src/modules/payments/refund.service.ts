import Stripe from "stripe";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { OrderModel } from "../orders/order.model.js";
import { PaymentModel } from "./payment.model.js";
import { notify } from "../notifications/notification.service.js";

/**
 * Refund state machine (stored on Payment.refund.status):
 *
 *   requested ──approve──► approved ──stripe accepted──► processing ──► succeeded
 *       │                    │                              │
 *       │                    │                              └──► failed ──approve──► (new attempt)
 *       │                    │
 *       └──reject──► rejected ◄──reject── approved/failed
 *
 * Legacy "confirmed" records are treated as terminal success (alias of "succeeded").
 * Payment.status and Order.financialStatus only change after Stripe reports "succeeded".
 */

const REFUND_APPROVABLE_FROM = ["requested", "failed"] as const;
const REFUND_REJECTABLE_FROM = ["requested", "approved", "failed"] as const;
const REFUND_IN_FLIGHT = ["approved", "processing"] as const;

function isRefundSuccess(status?: string | null) {
  return status === "succeeded" || status === "confirmed";
}

function mapStripeRefundStatus(status: Stripe.Refund["status"]): "succeeded" | "processing" | "failed" {
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "canceled") return "failed";
  return "processing";
}

function refundIdempotencyKey(paymentId: string, attempt: number) {
  return `refund-${paymentId}-attempt-${attempt}`;
}

let stripeClientOverride: Stripe | null = null;

/** Test hook: inject a fake Stripe client. Pass null to restore. */
export function setStripeClientForTests(client: Stripe | null) {
  stripeClientOverride = client;
}

function stripeConfigured() {
  return Boolean(stripeClientOverride || env.STRIPE_SECRET_KEY);
}

function getStripe(): Stripe {
  if (stripeClientOverride) return stripeClientOverride;
  if (!env.STRIPE_SECRET_KEY) throw new ApiError(503, "Stripe is not configured");
  return new Stripe(env.STRIPE_SECRET_KEY);
}

function conflictMessage(status: string | null | undefined, paymentStatus?: string) {
  if (paymentStatus === "refunded" || isRefundSuccess(status)) return "Refund has already been processed";
  if (status === "processing") return "A refund is already processing for this payment";
  if (status === "approved") return "Refund approval is already in progress";
  if (status === "rejected") return "This refund request was rejected";
  return "Payment is not eligible for a refund";
}

function stripeErrorMessage(error: unknown) {
  return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

type RefundCarrier = {
  orderId: unknown;
  amountMinor: number;
  currency: string;
  refund?: { decidedBy?: string | null; decidedAt?: Date | null; requestedBy?: string | null } | null;
};

function refundToPlain(refund: unknown): Record<string, any> {
  if (!refund || typeof refund !== "object") return {};
  const candidate = refund as { toObject?: () => Record<string, any> };
  if (typeof candidate.toObject === "function") return candidate.toObject();
  return { ...(refund as Record<string, any>) };
}

/** Marks the order refunded and clears the refund_review exception. No-op if already refunded. */
async function finalizeOrderRefund(payment: RefundCarrier, reference: string) {
  const order = await OrderModel.findById(payment.orderId).lean();
  if (!order || order.financialStatus === "refunded") return null;
  await OrderModel.findByIdAndUpdate(order._id, {
    financialStatus: "refunded",
    refundSummary: {
      decision: "approved",
      decidedBy: payment.refund?.decidedBy ?? "system",
      decidedAt: payment.refund?.decidedAt ?? new Date(),
      confirmedAt: new Date(),
      confirmationReference: reference,
      refundedAmountMinor: payment.amountMinor,
      currency: payment.currency
    },
    ...(order.adminException?.type === "refund_review" ? { adminException: null } : {})
  });
  return OrderModel.findById(order._id).lean();
}

async function notifyBuyerRefund(payment: RefundCarrier & { _id?: unknown }, order: { buyerId: unknown; orderNumber: string } | null, outcome: "succeeded" | "failed" | "rejected", reference?: string) {
  if (!order) return;
  const messages = {
    succeeded: { title: "Refund processed", message: `Your refund for order ${order.orderNumber} was processed successfully.` },
    failed: { title: "Refund failed", message: `We could not process your refund for order ${order.orderNumber}. Please contact support.` },
    rejected: { title: "Refund request rejected", message: `Your refund request for order ${order.orderNumber} was rejected.${reference ? ` Reason: ${reference}` : ""}` }
  } as const;
  const { title, message } = messages[outcome];
  void notify({
    userId: String(order.buyerId),
    type: "refund_update",
    title,
    message,
    link: "/dashboard/user?section=orders",
    relatedOrderId: String(payment.orderId)
  });
}

async function markRefundFailed(paymentId: string, attempt: number, message: string) {
  await PaymentModel.updateOne(
    { _id: paymentId, "refund.status": "approved", "refund.attempts": attempt },
    { $set: { "refund.status": "failed", "refund.lastError": message } }
  );
}

/** Applies the Stripe refund object's actual status. Only terminal "succeeded" flips payment/order. */
async function finalizeStripeRefund(paymentId: string, stripeRefund: Stripe.Refund) {
  const mapped = mapStripeRefundStatus(stripeRefund.status);
  const now = new Date();
  const set: Record<string, unknown> = {
    "refund.status": mapped,
    "refund.refundId": stripeRefund.id,
    "refund.stripeStatus": stripeRefund.status,
    "refund.processingAt": now,
    "refund.lastError": null
  };
  if (mapped === "succeeded") {
    set["refund.confirmedAt"] = now;
    set["status"] = "refunded";
  } else if (mapped === "failed") {
    set["refund.lastError"] = stripeRefund.failure_reason ?? "Stripe refund failed";
  }

  const updated = await PaymentModel.findOneAndUpdate(
    { _id: paymentId, "refund.status": { $in: [...REFUND_IN_FLIGHT] } },
    { $set: set },
    { new: true }
  ).lean();

  if (!updated) return PaymentModel.findById(paymentId).lean();

  if (mapped === "succeeded") {
    const order = await finalizeOrderRefund(updated, stripeRefund.id);
    await notifyBuyerRefund(updated, order, "succeeded");
  } else if (mapped === "failed") {
    const order = await OrderModel.findById(updated.orderId).lean();
    await notifyBuyerRefund(updated, order, "failed");
  }
  return updated;
}

async function callStripeRefund(payment: { _id: unknown; transactionId?: string | null; amountMinor: number; currency: string }, attempt: number) {
  const stripe = getStripe();
  try {
    return await stripe.refunds.create(
      { payment_intent: payment.transactionId as string, amount: payment.amountMinor },
      { idempotencyKey: refundIdempotencyKey(String(payment._id), attempt) }
    );
  } catch (error) {
    await markRefundFailed(String(payment._id), attempt, stripeErrorMessage(error));
    throw new ApiError(502, "Stripe refund request failed");
  }
}

/** Resumes an approval that was claimed but whose Stripe outcome was never recorded (crash window). */
async function resumeApprovedRefund(payment: { _id: unknown; transactionId?: string | null; amountMinor: number; currency: string; refund?: { attempts?: number } | null }, adminId: string) {
  const attempt = payment.refund?.attempts ?? 1;
  const stripeRefund = await callStripeRefund(payment, attempt);
  return finalizeStripeRefund(String(payment._id), stripeRefund);
}

export async function requestRefund(userId: string, paymentId: string, reason: string) {
  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new ApiError(404, "Payment not found");
  const order = await OrderModel.findOne({ _id: payment.orderId, buyerId: userId }).lean();
  if (!order || payment.status !== "paid") throw new ApiError(409, "Only your paid orders can request a refund");

  const current = payment.refund?.status ?? null;
  if (current && current !== "rejected" && current !== "failed") {
    throw new ApiError(409, "A refund workflow already exists");
  }

  const now = new Date();
  const previous = refundToPlain(payment.refund);
  payment.refund = {
    ...previous,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    status: "requested",
    reason,
    requestedBy: userId,
    requestedAt: now,
    attempts: previous.attempts ?? 0
  } as typeof payment.refund;
  await payment.save();

  if (!order.adminException) {
    await OrderModel.updateOne(
      { _id: order._id, adminException: null },
      { $set: { adminException: { type: "refund_review", note: `Refund requested: ${reason}`, actorId: userId, createdAt: now } } }
    );
  }
  return payment;
}

export async function approveRefund(adminId: string, paymentId: string, reason?: string) {
  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new ApiError(404, "Payment not found");
  if (payment.status !== "paid") throw new ApiError(409, "Only paid payments can be refunded");
  if (!payment.transactionId) throw new ApiError(409, "Payment transaction reference is missing");

  const order = await OrderModel.findById(payment.orderId).lean();
  if (order?.financialStatus === "refunded") throw new ApiError(409, "Order has already been refunded");

  const existingStatus = payment.refund?.status ?? null;

  if (existingStatus === "approved") {
    if (!stripeConfigured()) return payment;
    return resumeApprovedRefund(payment, adminId);
  }
  if (existingStatus && !(REFUND_APPROVABLE_FROM as readonly string[]).includes(existingStatus)) {
    throw new ApiError(409, conflictMessage(existingStatus, payment.status));
  }

  const now = new Date();
  const attempt = (payment.refund?.attempts ?? 0) + 1;
  const setFields: Record<string, unknown> = {
    "refund.status": "approved",
    "refund.amountMinor": payment.amountMinor,
    "refund.currency": payment.currency,
    "refund.decidedBy": adminId,
    "refund.decidedAt": now,
    "refund.attempts": attempt,
    "refund.requestedAt": payment.refund?.requestedAt ?? now
  };
  const refundReason = reason ?? payment.refund?.reason;
  if (refundReason) setFields["refund.reason"] = refundReason;
  if (payment.refund?.requestedBy) setFields["refund.requestedBy"] = payment.refund.requestedBy;

  const claimed = await PaymentModel.findOneAndUpdate(
    {
      _id: payment._id,
      status: "paid",
      $or: [{ refund: null }, { "refund.status": { $in: [...REFUND_APPROVABLE_FROM] } }]
    },
    {
      $set: setFields,
      $unset: {
        "refund.refundId": "",
        "refund.stripeStatus": "",
        "refund.lastError": "",
        "refund.confirmedAt": "",
        "refund.processingAt": ""
      }
    },
    { new: true }
  );

  if (!claimed) {
    const current = await PaymentModel.findById(paymentId).lean();
    throw new ApiError(409, conflictMessage(current?.refund?.status, current?.status));
  }

  if (!stripeConfigured()) return claimed;

  const stripeRefund = await callStripeRefund(payment, attempt);
  return finalizeStripeRefund(paymentId, stripeRefund);
}

export async function rejectRefund(adminId: string, paymentId: string, reason: string) {
  const payment = await PaymentModel.findById(paymentId);
  if (!payment) throw new ApiError(404, "Payment not found");
  const now = new Date();

  const updated = await PaymentModel.findOneAndUpdate(
    { _id: payment._id, "refund.status": { $in: [...REFUND_REJECTABLE_FROM] } },
    {
      $set: {
        "refund.status": "rejected",
        "refund.amountMinor": payment.amountMinor,
        "refund.currency": payment.currency,
        "refund.reason": reason,
        "refund.decidedBy": adminId,
        "refund.decidedAt": now,
        "refund.requestedAt": payment.refund?.requestedAt ?? now,
        "refund.requestedBy": payment.refund?.requestedBy ?? adminId
      }
    },
    { new: true }
  ).lean();

  if (!updated) {
    const current = await PaymentModel.findById(paymentId).lean();
    throw new ApiError(409, current?.refund ? conflictMessage(current.refund.status, current.status) : "No refund request to reject");
  }

  const order = await OrderModel.findById(payment.orderId).lean();
  if (order) {
    await OrderModel.findByIdAndUpdate(order._id, {
      refundSummary: { decision: "rejected", decidedBy: adminId, decidedAt: now },
      ...(order.adminException?.type === "refund_review" ? { adminException: null } : {})
    });
    await notifyBuyerRefund(updated, order, "rejected", reason);
  }
  return updated;
}

export async function confirmManualRefund(adminId: string, paymentId: string, confirmationReference: string) {
  const payment = await PaymentModel.findById(paymentId);
  if (!payment || payment.status !== "paid") throw new ApiError(409, "Only paid payments can be confirmed as refunded");
  if (isRefundSuccess(payment.refund?.status) || payment.refund?.status === "processing") {
    throw new ApiError(409, conflictMessage(payment.refund?.status, payment.status));
  }

  const now = new Date();
  const previous = refundToPlain(payment.refund);
  payment.refund = {
    ...previous,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    status: "succeeded",
    refundId: confirmationReference,
    reason: previous.reason,
    requestedBy: previous.requestedBy,
    requestedAt: previous.requestedAt ?? now,
    decidedBy: adminId,
    decidedAt: now,
    confirmedAt: now,
    attempts: previous.attempts ?? 0
  } as typeof payment.refund;
  payment.status = "refunded";
  await payment.save();

  const order = await finalizeOrderRefund(payment, confirmationReference);
  await notifyBuyerRefund(payment, order, "succeeded");
  return payment.toObject();
}

type StripeRefundSync = { refundId?: string | null; stripeStatus: Stripe.Refund["status"]; paymentIntent?: string | null };

/** Applies a Stripe-reported refund status. Idempotent: only in-flight refunds transition. */
async function syncStripeRefund({ refundId, stripeStatus, paymentIntent }: StripeRefundSync) {
  const mapped = mapStripeRefundStatus(stripeStatus as Stripe.Refund["status"]);
  const now = new Date();
  const set: Record<string, unknown> = {
    "refund.stripeStatus": stripeStatus,
    "refund.processingAt": now,
    "refund.lastError": null
  };
  if (refundId) set["refund.refundId"] = refundId;
  if (mapped === "succeeded") {
    set["refund.status"] = "succeeded";
    set["refund.confirmedAt"] = now;
    set["status"] = "refunded";
  } else if (mapped === "processing") {
    set["refund.status"] = "processing";
  } else {
    set["refund.status"] = "failed";
    set["refund.lastError"] = `Stripe reported refund status: ${stripeStatus}`;
  }

  const clauses: Record<string, unknown>[] = [];
  if (refundId) clauses.push({ "refund.refundId": refundId });
  if (paymentIntent) clauses.push({ transactionId: paymentIntent });
  if (clauses.length === 0) return { processed: true, outcome: "ignored" as const };

  const updated = await PaymentModel.findOneAndUpdate(
    { $or: clauses, "refund.status": { $in: [...REFUND_IN_FLIGHT] } },
    { $set: set },
    { new: true }
  ).lean();

  if (!updated) return { processed: true, outcome: "stale" as const };

  if (mapped === "succeeded") {
    const order = await finalizeOrderRefund(updated, refundId ?? "stripe");
    await notifyBuyerRefund(updated, order, "succeeded");
  } else if (mapped === "failed") {
    const order = await OrderModel.findById(updated.orderId).lean();
    await notifyBuyerRefund(updated, order, "failed");
  }
  return { processed: true, outcome: mapped };
}

/** Handles Stripe refund lifecycle webhooks (charge.refunded, charge.refund.*, refund.*). */
export async function handleStripeRefundEvent(event: Stripe.Event) {
  const object = event.data.object as Stripe.Refund | Stripe.Charge;

  if ((object as { object?: string }).object === "refund") {
    const refund = object as Stripe.Refund;
    return syncStripeRefund({
      refundId: refund.id,
      stripeStatus: refund.status,
      paymentIntent: typeof refund.payment_intent === "string" ? refund.payment_intent : null
    });
  }

  const charge = object as Stripe.Charge;
  const paymentIntent = typeof charge.payment_intent === "string" ? charge.payment_intent : null;
  if (!paymentIntent) return { processed: true, outcome: "ignored" as const };

  const embedded = charge.refunds?.data?.length ? charge.refunds.data[charge.refunds.data.length - 1] : null;
  if (embedded) {
    return syncStripeRefund({
      refundId: embedded.id,
      stripeStatus: embedded.status,
      paymentIntent
    });
  }
  if (event.type === "charge.refunded") {
    return syncStripeRefund({ stripeStatus: "succeeded", paymentIntent });
  }
  return { processed: true, outcome: "ignored" as const };
}
