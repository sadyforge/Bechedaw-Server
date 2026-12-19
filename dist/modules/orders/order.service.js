import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import mongoose, { Types } from "mongoose";
import { mongoDatabase } from "../../config/database.js";
import { ApiError } from "../../utils/api-error.js";
import { CategoryModel } from "../categories/category.model.js";
import { ListingModel } from "../listings/listing.model.js";
import { OrderModel } from "./order.model.js";
import { PaymentModel } from "../payments/payment.model.js";
export async function createCheckoutIntent(buyerId, listingId, shippingAddress, idempotencyKey) {
    const existingPayment = await PaymentModel.findOne({ provider: "stripe", idempotencyKey }).lean();
    if (existingPayment) {
        const existingOrder = await OrderModel.findById(existingPayment.orderId).lean();
        if (existingOrder?.buyerId !== buyerId)
            throw new ApiError(409, "Idempotency key belongs to another buyer");
        return { order: existingOrder, payment: existingPayment, reused: true };
    }
    const session = await mongoose.startSession();
    try {
        let order;
        let payment;
        await session.withTransaction(async () => {
            if (!listingId || !Types.ObjectId.isValid(listingId))
                throw new ApiError(400, "A valid listingId is required");
            const now = new Date();
            const listing = await ListingModel.findOne({
                _id: listingId,
                status: "active",
                $or: [
                    { reservation: null },
                    { "reservation.status": { $ne: "active" } },
                    { "reservation.expiresAt": { $lte: now } }
                ]
            }).session(session).lean();
            if (!listing)
                throw new ApiError(409, "Listing is unavailable or already reserved");
            if (String(listing.sellerId).trim() === String(buyerId).trim())
                throw new ApiError(400, "You cannot purchase your own listing");
            const category = await CategoryModel.findById(listing.categoryId).session(session).lean();
            const users = mongoDatabase.collection("users");
            // Better Auth stores user _id as ObjectId; match both ObjectId and string forms safely.
            const toUserFilter = (id) => (ObjectId.isValid(id) ? { $or: [{ _id: new ObjectId(id) }, { _id: id }] } : { _id: id });
            const seller = await users.findOne(toUserFilter(listing.sellerId));
            const buyer = await users.findOne(toUserFilter(buyerId));
            if (!seller || !buyer)
                throw new ApiError(400, "Buyer or seller account is unavailable");
            if (String(seller._id) === String(buyer._id) ||
                (seller.email && buyer.email && seller.email.toLowerCase() === buyer.email.toLowerCase())) {
                throw new ApiError(400, "You cannot purchase your own listing");
            }
            const reservationId = randomUUID();
            const orderNumber = `BD-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`;
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
            const reservation = { reservationId, buyerId, orderIntentId: orderNumber, status: "active", expiresAt, createdAt: now };
            const reserved = await ListingModel.findOneAndUpdate({ _id: listing._id, status: "active", $or: [{ reservation: null }, { "reservation.status": { $ne: "active" } }, { "reservation.expiresAt": { $lte: now } }] }, { $set: { reservation } }, { new: true, session }).lean();
            if (!reserved)
                throw new ApiError(409, "Listing was reserved by another buyer");
            order = new OrderModel({
                orderNumber,
                buyerId,
                sellerId: listing.sellerId,
                listingId: listing._id,
                amountMinor: listing.priceMinor,
                currency: listing.currency,
                fulfillmentStatus: "pending",
                financialStatus: "unpaid",
                shippingAddress,
                listingSnapshot: {
                    listingId: listing._id,
                    title: listing.title,
                    description: listing.description,
                    images: listing.images,
                    priceMinor: listing.priceMinor,
                    currency: listing.currency,
                    categoryName: category?.name ?? "Unknown",
                    condition: listing.condition,
                    location: listing.location,
                    sellerId: listing.sellerId
                },
                buyerSnapshot: { id: buyerId, name: buyer.name ?? "Buyer" },
                sellerSnapshot: { id: listing.sellerId, name: seller.name ?? "Seller", businessName: seller.businessName ?? null },
                reservationId
            });
            await order.save({ session });
            payment = new PaymentModel({
                orderId: order._id,
                provider: "stripe",
                idempotencyKey,
                amountMinor: listing.priceMinor,
                currency: listing.currency,
                status: "pending"
            });
            await payment.save({ session });
        });
        return { order, payment, reused: false };
    }
    finally {
        await session.endSession();
    }
}
export async function getBuyerOrders(buyerId) {
    return OrderModel.find({ buyerId }).sort({ createdAt: -1 }).lean();
}
export async function getOrderForBuyer(buyerId, id) {
    const order = await OrderModel.findOne({ _id: id, buyerId }).lean();
    if (!order)
        throw new ApiError(404, "Order not found");
    return order;
}
export async function listSellerSales(sellerId) {
    return OrderModel.find({ sellerId }).sort({ createdAt: -1 }).lean();
}
export async function listAllOrders() {
    return OrderModel.find().sort({ createdAt: -1 }).lean();
}
export async function shipOrder(sellerId, id) {
    const order = await OrderModel.findOneAndUpdate({ _id: id, sellerId, fulfillmentStatus: "confirmed", financialStatus: "paid" }, { $set: { fulfillmentStatus: "shipped", shippedAt: new Date() } }, { new: true }).lean();
    if (!order)
        throw new ApiError(409, "Only paid confirmed orders owned by the seller can be shipped");
    return order;
}
export async function deliverOrder(buyerId, id) {
    const order = await OrderModel.findOneAndUpdate({ _id: id, buyerId, fulfillmentStatus: "shipped", financialStatus: "paid" }, { $set: { fulfillmentStatus: "delivered", deliveredAt: new Date() } }, { new: true }).lean();
    if (!order)
        throw new ApiError(409, "Only shipped paid orders can be marked delivered by the buyer");
    return order;
}
