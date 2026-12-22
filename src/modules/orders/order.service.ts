import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import mongoose, { Types } from "mongoose";
import { mongoDatabase } from "../../config/database.js";
import { ApiError } from "../../utils/api-error.js";
import { CategoryModel } from "../categories/category.model.js";
import { ListingModel } from "../listings/listing.model.js";
import { OrderModel } from "./order.model.js";
import { PaymentModel } from "../payments/payment.model.js";
import { notify } from "../notifications/notification.service.js";

type ShippingAddress = {
  fullName?: string;
  line1: string;
  line2?: string;
  city: string;
  division?: string;
  postalCode?: string;
  country: string;
};

export async function createCheckoutIntent(buyerId: string, listingId: string, shippingAddress: ShippingAddress, idempotencyKey: string) {
  const existingPayment = await PaymentModel.findOne({ provider: "stripe", idempotencyKey }).lean();
  if (existingPayment) {
    const existingOrder = await OrderModel.findById(existingPayment.orderId).lean();
    if (existingOrder?.buyerId !== buyerId) throw new ApiError(409, "Idempotency key belongs to another buyer");
    return { order: existingOrder, payment: existingPayment, reused: true };
  }

  const session = await mongoose.startSession();
  try {
    let order;
    let payment;
    await session.withTransaction(async () => {
      if (!listingId || !Types.ObjectId.isValid(listingId)) throw new ApiError(400, "A valid listingId is required");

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
      if (!listing) throw new ApiError(409, "Listing is unavailable or already reserved");
      if (String(listing.sellerId).trim() === String(buyerId).trim()) throw new ApiError(400, "You cannot purchase your own listing");

      const category = await CategoryModel.findById(listing.categoryId).session(session).lean();
      const users = mongoDatabase.collection<{ _id: string | ObjectId; name?: string; email?: string; businessName?: string | null }>("users");
      // Better Auth stores user _id as ObjectId; match both ObjectId and string forms safely.
      const toUserFilter = (id: string) => (ObjectId.isValid(id) ? { $or: [{ _id: new ObjectId(id) }, { _id: id }] } : { _id: id });
      const seller = await users.findOne(toUserFilter(listing.sellerId) as never);
      const buyer = await users.findOne(toUserFilter(buyerId) as never);
      if (!seller || !buyer) throw new ApiError(400, "Buyer or seller account is unavailable");
      if (
        String(seller._id) === String(buyer._id) ||
        (seller.email && buyer.email && seller.email.toLowerCase() === buyer.email.toLowerCase())
      ) {
        throw new ApiError(400, "You cannot purchase your own listing");
      }

      const reservationId = randomUUID();
      const orderNumber = `BD-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 6).toUpperCase()}`;
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
      const reservation = { reservationId, buyerId, orderIntentId: orderNumber, status: "active", expiresAt, createdAt: now } as const;

      const reserved = await ListingModel.findOneAndUpdate(
        { _id: listing._id, status: "active", $or: [{ reservation: null }, { "reservation.status": { $ne: "active" } }, { "reservation.expiresAt": { $lte: now } }] },
        { $set: { reservation } },
        { new: true, session }
      ).lean();
      if (!reserved) throw new ApiError(409, "Listing was reserved by another buyer");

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
  } finally {
    await session.endSession();
  }
}

export async function getBuyerOrders(buyerId: string) {
  return OrderModel.find({ buyerId }).sort({ createdAt: -1 }).lean();
}

export async function getOrderForBuyer(buyerId: string, id: string) {
  const order = await OrderModel.findOne({ _id: id, buyerId }).lean();
  if (!order) throw new ApiError(404, "Order not found");
  return order;
}

export async function getOrderForSeller(sellerId: string, id: string) {
  const order = await OrderModel.findOne({ _id: id, sellerId }).lean();
  if (!order) throw new ApiError(404, "Order not found");
  return order;
}

export async function getOrderReceipt(userId: string, isAdmin: boolean, orderId: string) {
  const order = await OrderModel.findById(orderId).lean();
  if (!order) throw new ApiError(404, "Order not found");
  if (!isAdmin && order.buyerId !== userId && order.sellerId !== userId) {
    throw new ApiError(404, "Order not found");
  }
  if (order.financialStatus !== "paid") {
    throw new ApiError(409, "Receipt is available only for paid orders");
  }
  const payment = await PaymentModel.findOne({ orderId: order._id, status: "paid" }).lean();
  return {
    receipt: {
      orderNumber: order.orderNumber,
      issuedAt: new Date().toISOString(),
      currency: order.currency,
      amountMinor: order.amountMinor,
      financialStatus: order.financialStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      shippingAddress: order.shippingAddress ?? null,
      listingSnapshot: order.listingSnapshot ?? null,
      buyerSnapshot: order.buyerSnapshot ?? null,
      sellerSnapshot: order.sellerSnapshot ?? null,
      payment: payment
        ? {
            transactionId: payment.transactionId ?? null,
            provider: payment.provider,
            paidAt: payment.paidAt ?? null,
            verifiedAt: payment.verifiedAt ?? null
          }
        : null,
      shippedAt: order.shippedAt ?? null,
      deliveredAt: order.deliveredAt ?? null,
      createdAt: order.createdAt ?? null
    }
  };
}

export async function listSellerSales(sellerId: string) {
  return OrderModel.find({ sellerId }).sort({ createdAt: -1 }).lean();
}

export async function getSellerSalesAnalytics(sellerId: string) {
  const [monthlyRevenue, orderStats] = await Promise.all([
    OrderModel.aggregate([
      { $match: { sellerId, financialStatus: "paid" } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, amountMinor: { $sum: "$amountMinor" }, orders: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]),
    OrderModel.aggregate([
      { $match: { sellerId } },
      { $group: { _id: "$fulfillmentStatus", count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ])
  ]);
  return { monthlyRevenue, orderStats };
}

export async function listAllOrders() {
  return OrderModel.find().sort({ createdAt: -1 }).lean();
}

export async function shipOrder(sellerId: string, id: string) {
  const order = await OrderModel.findOneAndUpdate(
    { _id: id, sellerId, fulfillmentStatus: "confirmed", financialStatus: "paid" },
    { $set: { fulfillmentStatus: "shipped", shippedAt: new Date() } },
    { new: true }
  ).lean();
  if (!order) throw new ApiError(409, "Only paid confirmed orders owned by the seller can be shipped");
  void notify({
    userId: String(order.buyerId),
    type: "order_shipped",
    title: "Order shipped",
    message: `Order ${order.orderNumber} ("${order.listingSnapshot?.title ?? "item"}") has been shipped. Mark it delivered once you receive it.`,
    link: "/dashboard/user?section=orders",
    relatedOrderId: String(order._id)
  });
  return order;
}

export async function deliverOrder(buyerId: string, id: string) {
  const order = await OrderModel.findOneAndUpdate(
    { _id: id, buyerId, fulfillmentStatus: "shipped", financialStatus: "paid" },
    { $set: { fulfillmentStatus: "delivered", deliveredAt: new Date() } },
    { new: true }
  ).lean();
  if (!order) throw new ApiError(409, "Only shipped paid orders can be marked delivered by the buyer");
  void notify({
    userId: String(order.sellerId),
    type: "order_delivered",
    title: "Order delivered",
    message: `Order ${order.orderNumber} ("${order.listingSnapshot?.title ?? "item"}") was marked delivered by the buyer.`,
    link: "/dashboard/seller?section=sales",
    relatedOrderId: String(order._id)
  });
  return order;
}

export async function cancelOrder(userId: string, orderId: string, reason: string) {
  const session = await mongoose.startSession();
  const cancelledRef: { current: { id: string; buyerId: string; sellerId: string; orderNumber: string; title: string } | null } = { current: null };
  try {
    let order;
    await session.withTransaction(async () => {
      order = await OrderModel.findOne({ _id: orderId, buyerId: userId }).session(session);
      if (!order) throw new ApiError(404, "Order not found");

      if (order.fulfillmentStatus === "cancelled") {
        return;
      }

      if (order.fulfillmentStatus !== "pending" || order.financialStatus !== "unpaid") {
        throw new ApiError(409, "Only your own unpaid pending orders can be cancelled");
      }

      order.fulfillmentStatus = "cancelled";
      order.cancellation = { reason: "buyer_cancelled", note: reason, actorId: userId, cancelledAt: new Date() };
      await order.save({ session });
      cancelledRef.current = {
        id: String(order._id),
        buyerId: String(order.buyerId),
        sellerId: String(order.sellerId),
        orderNumber: order.orderNumber,
        title: order.listingSnapshot?.title ?? "item"
      };

      if (order.reservationId) {
        await ListingModel.updateOne(
          { _id: order.listingId, "reservation.reservationId": order.reservationId, "reservation.status": "active" },
          { $set: { "reservation.status": "released", "reservation.releasedAt": new Date() } },
          { session }
        );
      }
    });
    const cancelledOrder = cancelledRef.current;
    if (cancelledOrder) {
      void notify({
        userId: cancelledOrder.sellerId,
        type: "order_cancelled",
        title: "Order cancelled",
        message: `Order ${cancelledOrder.orderNumber} ("${cancelledOrder.title}") was cancelled by the buyer before payment.`,
        link: "/dashboard/seller?section=sales",
        relatedOrderId: cancelledOrder.id
      });
    }
    return order;
  } finally {
    await session.endSession();
  }
}

export async function cancelOrderByAdmin(adminId: string, orderId: string, reason: string) {
  const session = await mongoose.startSession();
  const cancelledRef: { current: { id: string; buyerId: string; sellerId: string; orderNumber: string; title: string } | null } = { current: null };
  try {
    let order;
    await session.withTransaction(async () => {
      order = await OrderModel.findById(orderId).session(session);
      if (!order) throw new ApiError(404, "Order not found");

      if (order.fulfillmentStatus === "cancelled") {
        return;
      }

      if (order.fulfillmentStatus === "delivered") throw new ApiError(409, "Delivered orders cannot be cancelled");

      order.fulfillmentStatus = "cancelled";
      order.cancellation = { reason: "admin_cancelled", note: reason, actorId: adminId, cancelledAt: new Date() };

      if (order.financialStatus === "paid") {
        order.adminException = { type: "refund_review", note: `Admin cancelled paid order: ${reason}`, actorId: adminId, createdAt: new Date() };
        order.refundSummary = { decision: "none", decidedBy: adminId, decidedAt: new Date() };
      } else {
        if (order.reservationId) {
          await ListingModel.updateOne(
            { _id: order.listingId, "reservation.reservationId": order.reservationId, "reservation.status": "active" },
            { $set: { "reservation.status": "released", "reservation.releasedAt": new Date() } },
            { session }
          );
        }
      }

      await order.save({ session });
      cancelledRef.current = {
        id: String(order._id),
        buyerId: String(order.buyerId),
        sellerId: String(order.sellerId),
        orderNumber: order.orderNumber,
        title: order.listingSnapshot?.title ?? "item"
      };
    });
    const cancelledOrder = cancelledRef.current;
    if (cancelledOrder) {
      for (const recipientId of [cancelledOrder.buyerId, cancelledOrder.sellerId]) {
        void notify({
          userId: recipientId,
          type: "order_cancelled",
          title: "Order cancelled by admin",
          message: `Order ${cancelledOrder.orderNumber} ("${cancelledOrder.title}") was cancelled by an administrator. Reason: ${reason}`,
          link: recipientId === cancelledOrder.buyerId ? "/dashboard/user?section=orders" : "/dashboard/seller?section=sales",
          relatedOrderId: cancelledOrder.id
        });
      }
    }
    return order;
  } finally {
    await session.endSession();
  }
}

