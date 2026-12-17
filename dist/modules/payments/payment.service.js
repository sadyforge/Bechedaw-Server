import Stripe from "stripe";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";
import { OrderModel } from "../orders/order.model.js";
import { PaymentModel } from "./payment.model.js";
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
