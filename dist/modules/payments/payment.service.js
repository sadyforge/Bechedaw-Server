import Stripe from "stripe";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { OrderModel } from "../orders/order.model.js";
import { PaymentModel } from "./payment.model.js";
import mongoose from "mongoose";
import { ListingModel } from "../listings/listing.model.js";
export async function createCheckoutSession(userId, orderId, idempotencyKey) {
    if (!env.STRIPE_SECRET_KEY)
        throw new ApiError(503, "Stripe is not configured");
    const order = await OrderModel.findOne({ _id: orderId, buyerId: userId, fulfillmentStatus: "pending", financialStatus: "unpaid" }).lean();
    if (!order || !order.reservationId)
        throw new ApiError(409, "Order is not eligible for payment");
    const payment = await PaymentModel.findOne({ orderId: order._id, status: "pending" });
    if (!payment)
        throw new ApiError(409, "Pending payment attempt not found");
    const stripe = new Stripe(env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: [{ price_data: { currency: order.currency.toLowerCase(), product_data: { name: order.listingSnapshot.title }, unit_amount: order.amountMinor }, quantity: 1 }],
        metadata: { orderId: String(order._id), paymentId: String(payment._id), reservationId: order.reservationId },
        success_url: `${env.FRONTEND_ORIGIN}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${env.FRONTEND_ORIGIN}/checkout/cancelled`
    }, { idempotencyKey });
    await PaymentModel.updateOne({ _id: payment._id, status: "pending" }, { $set: { providerSessionId: session.id } });
    return { sessionId: session.id, checkoutUrl: session.url, orderId: order._id, paymentId: payment._id };
}
function safeGatewayResponse(session) {
    return { id: session.id, paymentStatus: session.payment_status, amountTotal: session.amount_total, currency: session.currency, paymentIntent: session.payment_intent };
}
export async function handleStripeEvent(event) {
    if (!env.STRIPE_SECRET_KEY)
        throw new ApiError(503, "Stripe is not configured");
    if (!["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired"].includes(event.type))
        return { ignored: true };
    const sessionObject = event.data.object;
    const metadata = sessionObject.metadata ?? {};
    const paymentId = metadata.paymentId;
    const orderId = metadata.orderId;
    if (!paymentId || !orderId)
        throw new ApiError(400, "Stripe event is missing checkout metadata");
    if (event.type === "checkout.session.async_payment_failed" || event.type === "checkout.session.expired") {
        await PaymentModel.updateOne({ _id: paymentId, status: "pending" }, { $set: { status: "failed", failureReason: event.type, gatewayResponse: { eventId: event.id, sessionId: sessionObject.id } } });
        await releaseReservationForFailedPayment(orderId, metadata.reservationId, event.type);
        return { processed: true, outcome: "failed" };
    }
    if (sessionObject.payment_status !== "paid")
        return { processed: true, outcome: "pending" };
    const session = await mongoose.startSession();
    try {
        let outcome = "confirmed";
        await session.withTransaction(async () => {
            const payment = await PaymentModel.findOne({ _id: paymentId, orderId }).session(session);
            const order = await (await import("../orders/order.model.js")).OrderModel.findById(orderId).session(session);
            if (!payment || !order)
                throw new ApiError(404, "Payment or order not found");
            const evidence = { eventId: event.id, ...safeGatewayResponse(sessionObject), verifiedAt: new Date() };
            if (payment.status === "paid")
                return;
            if (sessionObject.amount_total !== order.amountMinor || sessionObject.currency?.toUpperCase() !== order.currency)
                throw new ApiError(409, "Stripe amount or currency does not match the order");
            payment.status = "paid";
            payment.paidAt = new Date();
            payment.verifiedAt = new Date();
            payment.transactionId = typeof sessionObject.payment_intent === "string" ? sessionObject.payment_intent : sessionObject.id;
            payment.gatewayResponse = evidence;
            await payment.save({ session });
            const listing = await ListingModel.findById(order.listingId).session(session);
            const reservation = listing?.reservation;
            const reservationMatches = Boolean(reservation && reservation.reservationId === order.reservationId && reservation.status === "active" && reservation.buyerId === order.buyerId);
            if (!listing || !reservation || !reservationMatches || listing.status !== "active" || (reservation.expiresAt && reservation.expiresAt.getTime() <= Date.now())) {
                outcome = "refund_review";
                order.adminException = { type: "refund_review", note: "Verified Stripe payment did not have a valid active reservation", actorId: "system", createdAt: new Date() };
                await order.save({ session });
                return;
            }
            listing.status = "sold";
            reservation.status = "converted";
            reservation.releasedAt = new Date();
            await listing.save({ session });
            order.financialStatus = "paid";
            order.fulfillmentStatus = "confirmed";
            await order.save({ session });
        });
        return { processed: true, outcome };
    }
    finally {
        await session.endSession();
    }
}
async function releaseReservationForFailedPayment(orderId, reservationId, reason) {
    const { OrderModel } = await import("../orders/order.model.js");
    const order = await OrderModel.findById(orderId);
    if (!order)
        return;
    await ListingModel.updateOne({ _id: order.listingId, "reservation.reservationId": reservationId, "reservation.status": "active" }, { $set: { "reservation.status": "released", "reservation.releasedAt": new Date() } });
    await OrderModel.updateOne({ _id: order._id, fulfillmentStatus: "pending", financialStatus: "unpaid" }, { $set: { fulfillmentStatus: "cancelled", cancellation: { reason: reason === "checkout.session.expired" ? "expired_unpaid" : "payment_failed", actorId: "stripe", cancelledAt: new Date() } } });
}
