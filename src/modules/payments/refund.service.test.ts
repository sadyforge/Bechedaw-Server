import assert from "node:assert/strict";
import test from "node:test";
import type Stripe from "stripe";
import { PaymentModel } from "./payment.model.js";
import { OrderModel } from "../orders/order.model.js";
import { NotificationModel } from "../notifications/notification.model.js";
import {
  approveRefund,
  confirmManualRefund,
  rejectRefund,
  requestRefund,
  setStripeClientForTests
} from "./refund.service.js";
import { ApiError } from "../../utils/api-error.js";

const originalStatics = {
  paymentFindById: PaymentModel.findById,
  paymentFindOneAndUpdate: PaymentModel.findOneAndUpdate,
  paymentUpdateOne: PaymentModel.updateOne,
  orderFindOne: OrderModel.findOne,
  orderFindById: OrderModel.findById,
  orderFindByIdAndUpdate: OrderModel.findByIdAndUpdate,
  orderUpdateOne: OrderModel.updateOne,
  notifyCreate: NotificationModel.create
};

function restoreStatics() {
  PaymentModel.findById = originalStatics.paymentFindById;
  PaymentModel.findOneAndUpdate = originalStatics.paymentFindOneAndUpdate;
  PaymentModel.updateOne = originalStatics.paymentUpdateOne;
  OrderModel.findOne = originalStatics.orderFindOne;
  OrderModel.findById = originalStatics.orderFindById;
  OrderModel.findByIdAndUpdate = originalStatics.orderFindByIdAndUpdate;
  OrderModel.updateOne = originalStatics.orderUpdateOne;
  NotificationModel.create = originalStatics.notifyCreate;
  setStripeClientForTests(null);
}

type PlainPayment = Record<string, any>;
type PlainOrder = Record<string, any>;

function makePayment(overrides: PlainPayment = {}) {
  const plain: PlainPayment = {
    _id: "pay-1",
    orderId: "order-1",
    status: "paid",
    transactionId: "pi_123",
    amountMinor: 150000,
    currency: "BDT",
    provider: "stripe",
    refund: null,
    ...overrides
  };
  const doc: PlainPayment = {
    ...plain,
    save: async () => doc,
    toObject() {
      const { save, toObject, lean, ...rest } = doc;
      return { ...rest };
    },
    lean: async () => plain
  };
  return { doc, plain };
}

function makeOrder(overrides: PlainOrder = {}) {
  return {
    _id: "order-1",
    buyerId: "buyer-1",
    sellerId: "seller-1",
    orderNumber: "BD-TEST-1",
    financialStatus: "paid",
    fulfillmentStatus: "confirmed",
    adminException: null,
    ...overrides
  };
}

function leanResult(value: unknown) {
  return { lean: async () => value };
}

function stubPaymentFindById(doc: PlainPayment) {
  PaymentModel.findById = (() => doc) as never;
}

function stubOrderLookups(order: PlainOrder) {
  OrderModel.findOne = (() => leanResult(order)) as never;
  OrderModel.findById = (() => leanResult(order)) as never;
  OrderModel.updateOne = (async () => ({ modifiedCount: 1 })) as never;
}

function stubNotifications() {
  NotificationModel.create = (async () => ({})) as never;
}

function fakeStripe(createImpl: (params: any, opts: any) => Promise<any>) {
  const calls: Array<{ params: any; opts: any }> = [];
  const client = {
    refunds: {
      create: async (params: any, opts: any) => {
        calls.push({ params, opts });
        return createImpl(params, opts);
      }
    }
  } as unknown as Stripe;
  setStripeClientForTests(client);
  return calls;
}

const succeededStripeRefund = (params: any) => ({
  id: "re_test_1",
  object: "refund",
  status: "succeeded",
  payment_intent: params.payment_intent,
  amount: params.amount,
  currency: "bdt",
  failure_reason: null
});

test("buyer refund request creates a requested refund and flags the order for review", async () => {
  try {
    const { doc, plain } = makePayment();
    const order = makeOrder();
    stubPaymentFindById(doc);
    stubOrderLookups(order);
    stubNotifications();
    let exceptionUpdate: any;
    OrderModel.updateOne = (async (_filter: any, update: any) => {
      exceptionUpdate = update;
      return { modifiedCount: 1 };
    }) as never;

    const result = await requestRefund("buyer-1", "pay-1", "Item not as described");

    assert.equal(result, doc);
    assert.equal(doc.refund.status, "requested");
    assert.equal(doc.refund.reason, "Item not as described");
    assert.equal(doc.refund.requestedBy, "buyer-1");
    assert.equal(doc.refund.amountMinor, 150000);
    assert.equal(exceptionUpdate.$set.adminException.type, "refund_review");
    assert.equal(exceptionUpdate.$set.adminException.actorId, "buyer-1");
  } finally {
    restoreStatics();
  }
});

test("refund request is rejected for an unpaid payment", async () => {
  try {
    const { doc } = makePayment({ status: "pending", transactionId: null });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder({ financialStatus: "unpaid" }));
    stubNotifications();

    await assert.rejects(
      () => requestRefund("buyer-1", "pay-1", "mistake"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
    assert.equal(doc.refund, null);
  } finally {
    restoreStatics();
  }
});

test("refund request is rejected while another refund workflow is active", async () => {
  try {
    const { doc } = makePayment({ refund: { status: "requested", reason: "first" } });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder());
    stubNotifications();

    await assert.rejects(
      () => requestRefund("buyer-1", "pay-1", "second"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
  } finally {
    restoreStatics();
  }
});

test("admin approval of an already succeeded refund is rejected", async () => {
  try {
    const { doc } = makePayment({ refund: { status: "succeeded", refundId: "re_old" } });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder({ financialStatus: "refunded" }));
    stubNotifications();
    let claimAttempts = 0;
    PaymentModel.findOneAndUpdate = (async () => {
      claimAttempts += 1;
      return null;
    }) as never;

    await assert.rejects(
      () => approveRefund("admin-1", "pay-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
    assert.equal(claimAttempts, 0);
  } finally {
    restoreStatics();
  }
});

test("legacy confirmed refund records block new approvals", async () => {
  try {
    const { doc } = makePayment({ refund: { status: "confirmed", refundId: "re_legacy" } });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder());
    stubNotifications();

    await assert.rejects(
      () => approveRefund("admin-1", "pay-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
  } finally {
    restoreStatics();
  }
});

test("concurrent approval loses the atomic claim and returns 409", async () => {
  try {
    const { doc, plain } = makePayment({ refund: { status: "requested", reason: "damaged" } });
    stubPaymentFindById(doc);
    const order = makeOrder();
    stubOrderLookups(order);
    stubNotifications();

    PaymentModel.findOneAndUpdate = (async () => {
      // Simulate another admin winning the claim first.
      plain.refund = { ...plain.refund, status: "processing", refundId: "re_winner" };
      return null;
    }) as never;

    await assert.rejects(
      () => approveRefund("admin-2", "pay-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409 && /processing/i.test(error.message)
    );
  } finally {
    restoreStatics();
  }
});

test("invalid transitions are rejected: approve rejected, reject processing, approve unpaid", async () => {
  try {
    stubNotifications();

    const rejected = makePayment({ refund: { status: "rejected", reason: "no" } });
    stubPaymentFindById(rejected.doc);
    stubOrderLookups(makeOrder());
    await assert.rejects(() => approveRefund("admin-1", "pay-1"), (e: unknown) => e instanceof ApiError && e.statusCode === 409);

    const processing = makePayment({ refund: { status: "processing", refundId: "re_1" } });
    stubPaymentFindById(processing.doc);
    stubOrderLookups(makeOrder());
    PaymentModel.findOneAndUpdate = (() => leanResult(null)) as never;
    await assert.rejects(() => rejectRefund("admin-1", "pay-1", "changed mind"), (e: unknown) => e instanceof ApiError && e.statusCode === 409);

    const unpaid = makePayment({ status: "pending", transactionId: null });
    stubPaymentFindById(unpaid.doc);
    stubOrderLookups(makeOrder({ financialStatus: "unpaid" }));
    await assert.rejects(() => approveRefund("admin-1", "pay-1"), (e: unknown) => e instanceof ApiError && e.statusCode === 409);
  } finally {
    restoreStatics();
  }
});

test("Stripe API failure marks the refund failed and never refunds the payment", async () => {
  try {
    const { doc, plain } = makePayment({ refund: { status: "requested", reason: "damaged" } });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder());
    stubNotifications();

    let claimUpdate: any;
    PaymentModel.findOneAndUpdate = (async (_filter: any, update: any) => {
      claimUpdate = update;
      return { lean: async () => plain };
    }) as never;
    const failureUpdates: any[] = [];
    PaymentModel.updateOne = (async (_filter: any, update: any) => {
      failureUpdates.push(update);
      return { modifiedCount: 1 };
    }) as never;

    fakeStripe(async () => {
      throw new Error("Stripe is down");
    });

    await assert.rejects(
      () => approveRefund("admin-1", "pay-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 502
    );

    assert.equal(claimUpdate.$set["refund.status"], "approved");
    assert.equal(claimUpdate.$set["refund.attempts"], 1);
    assert.equal(failureUpdates.length, 1);
    assert.equal(failureUpdates[0].$set["refund.status"], "failed");
    assert.equal(failureUpdates[0].$set["refund.lastError"], "Stripe is down");
    assert.equal(plain.status, "paid");
  } finally {
    restoreStatics();
  }
});

test("successful approval refunds the full captured amount via the original PaymentIntent", async () => {
  try {
    const { doc, plain } = makePayment({ refund: { status: "requested", reason: "damaged", requestedBy: "buyer-1" } });
    stubPaymentFindById(doc);
    const order = makeOrder({ adminException: { type: "refund_review", note: "x", actorId: "system", createdAt: new Date() } });
    stubOrderLookups(order);
    stubNotifications();

    const finalizedPlain: PlainPayment = {
      ...plain,
      status: "refunded",
      refund: { status: "succeeded", refundId: "re_test_1", decidedBy: "admin-1", decidedAt: new Date(), amountMinor: 150000, currency: "BDT" }
    };
    let finalizeUpdate: any;
    let fouCalls = 0;
    PaymentModel.findOneAndUpdate = ((_filter: any, update: any) => {
      fouCalls += 1;
      if (fouCalls === 1) return leanResult(plain);
      finalizeUpdate = update;
      return leanResult(finalizedPlain);
    }) as never;

    const orderUpdates: any[] = [];
    OrderModel.findByIdAndUpdate = (async (_id: any, update: any) => {
      orderUpdates.push(update);
      order.financialStatus = "refunded";
      return order;
    }) as never;

    const calls = fakeStripe(async (params) => succeededStripeRefund(params));

    const result = await approveRefund("admin-1", "pay-1", "approved by admin");

    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0]!.params, { payment_intent: "pi_123", amount: 150000 });
    assert.equal(calls[0]!.opts.idempotencyKey, "refund-pay-1-attempt-1");
    assert.equal(finalizeUpdate.$set["refund.status"], "succeeded");
    assert.equal(finalizeUpdate.$set["refund.refundId"], "re_test_1");
    assert.equal(finalizeUpdate.$set["status"], "refunded");
    assert.equal(orderUpdates.length, 1);
    assert.equal(orderUpdates[0].financialStatus, "refunded");
    assert.equal(orderUpdates[0].refundSummary.confirmationReference, "re_test_1");
    assert.equal(orderUpdates[0].refundSummary.refundedAmountMinor, 150000);
    assert.equal(orderUpdates[0].adminException, null);
    assert.equal((result as PlainPayment).refund.status, "succeeded");
  } finally {
    restoreStatics();
  }
});

test("pending Stripe refund stays processing and does not refund the order", async () => {
  try {
    const { doc, plain } = makePayment({ refund: { status: "requested" } });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder());
    stubNotifications();

    const finalizedPlain: PlainPayment = {
      ...plain,
      refund: { status: "processing", refundId: "re_pending", stripeStatus: "pending" }
    };
    let finalizeUpdate: any;
    let fouCalls = 0;
    PaymentModel.findOneAndUpdate = ((_filter: any, update: any) => {
      fouCalls += 1;
      if (fouCalls === 1) return leanResult(plain);
      finalizeUpdate = update;
      return leanResult(finalizedPlain);
    }) as never;
    let orderWrites = 0;
    OrderModel.findByIdAndUpdate = (async () => {
      orderWrites += 1;
      return {};
    }) as never;

    fakeStripe(async (params) => ({
      id: "re_pending",
      object: "refund",
      status: "pending",
      payment_intent: params.payment_intent,
      amount: params.amount,
      currency: "bdt",
      failure_reason: null
    }));

    const result = await approveRefund("admin-1", "pay-1");

    assert.equal(finalizeUpdate.$set["refund.status"], "processing");
    assert.equal(finalizeUpdate.$set["status"], undefined);
    assert.equal(orderWrites, 0);
    assert.equal((result as PlainPayment).refund.status, "processing");
  } finally {
    restoreStatics();
  }
});

test("admin rejection closes the refund workflow and records the decision", async () => {
  try {
    const { plain } = makePayment({ refund: { status: "requested", reason: "damaged", requestedBy: "buyer-1" } });
    stubPaymentFindById({ ...plain, save: async () => ({}), toObject: () => plain, lean: async () => plain } as PlainPayment);
    const order = makeOrder({ adminException: { type: "refund_review", note: "x", actorId: "system", createdAt: new Date() } });
    stubOrderLookups(order);
    stubNotifications();

    const rejectedPlain: PlainPayment = { ...plain, refund: { ...plain.refund, status: "rejected", decidedBy: "admin-1", decidedAt: new Date() } };
    PaymentModel.findOneAndUpdate = (() => leanResult(rejectedPlain)) as never;

    const orderUpdates: any[] = [];
    OrderModel.findByIdAndUpdate = (async (_id: any, update: any) => {
      orderUpdates.push(update);
      return order;
    }) as never;

    const result = await rejectRefund("admin-1", "pay-1", "outside policy window");

    assert.equal((result as PlainPayment).refund.status, "rejected");
    assert.equal(orderUpdates[0].refundSummary.decision, "rejected");
    assert.equal(orderUpdates[0].adminException, null);
  } finally {
    restoreStatics();
  }
});

test("manual refund confirmation is idempotent against already-refunded payments", async () => {
  try {
    const { doc } = makePayment({ status: "refunded", refund: { status: "succeeded", refundId: "re_1" } });
    stubPaymentFindById(doc);
    stubOrderLookups(makeOrder({ financialStatus: "refunded" }));
    stubNotifications();

    await assert.rejects(
      () => confirmManualRefund("admin-1", "pay-1", "manual-ref-1"),
      (error: unknown) => error instanceof ApiError && error.statusCode === 409
    );
  } finally {
    restoreStatics();
  }
});
