import { model, Schema } from "mongoose";

const addressSchema = new Schema(
  {
    fullName: { type: String, trim: true, maxlength: 100 },
    line1: { type: String, required: true, trim: true, maxlength: 160 },
    line2: { type: String, trim: true, maxlength: 160 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    division: { type: String, trim: true, maxlength: 80 },
    postalCode: { type: String, trim: true, maxlength: 20 },
    country: { type: String, required: true, default: "BD", uppercase: true }
  },
  { _id: false, strict: true }
);

const listingSnapshotSchema = new Schema(
  {
    listingId: { type: Schema.Types.ObjectId, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    images: { type: [String], required: true },
    priceMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true },
    categoryName: { type: String, required: true },
    condition: { type: String, required: true },
    location: { type: String, required: true },
    sellerId: { type: String, required: true }
  },
  { _id: false, strict: true }
);

const cancellationSchema = new Schema(
  {
    reason: { type: String, enum: ["expired_unpaid", "buyer_cancelled", "admin_cancelled", "payment_failed", "other"], required: true },
    note: { type: String, maxlength: 500 },
    actorId: { type: String, required: true },
    cancelledAt: { type: Date, required: true }
  },
  { _id: false, strict: true }
);

const refundSummarySchema = new Schema(
  {
    requestedAt: Date,
    decision: { type: String, enum: ["none", "approved", "rejected"] },
    decidedBy: String,
    decidedAt: Date,
    confirmedAt: Date,
    confirmationReference: String,
    refundedAmountMinor: { type: Number, min: 1 },
    currency: String
  },
  { _id: false, strict: true }
);

const adminExceptionSchema = new Schema(
  {
    type: { type: String, enum: ["delivery_confirmation_override", "refund_review", "other"], required: true },
    note: { type: String, required: true, maxlength: 1000 },
    actorId: { type: String, required: true },
    createdAt: { type: Date, required: true }
  },
  { _id: false, strict: true }
);

const orderSchema = new Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    buyerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    listingId: { type: Schema.Types.ObjectId, required: true, index: true },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: "BDT", uppercase: true },
    fulfillmentStatus: { type: String, enum: ["pending", "confirmed", "shipped", "delivered", "cancelled"], default: "pending", index: true },
    financialStatus: { type: String, enum: ["unpaid", "paid", "refunded", "partial_refund"], default: "unpaid", index: true },
    shippingAddress: { type: addressSchema, required: true },
    listingSnapshot: { type: listingSnapshotSchema, required: true },
    buyerSnapshot: { id: { type: String, required: true }, name: { type: String, required: true } },
    sellerSnapshot: { id: { type: String, required: true }, name: { type: String, required: true }, businessName: { type: String, default: null } },
    reservationId: { type: String, default: null },
    cancellation: { type: cancellationSchema, default: null },
    refundSummary: { type: refundSummarySchema, default: null },
    adminException: { type: adminExceptionSchema, default: null },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null }
  },
  { timestamps: true, strict: true, collection: "orders" }
);

orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, createdAt: -1 });
orderSchema.index({ fulfillmentStatus: 1, financialStatus: 1, createdAt: -1 });

export const OrderModel = model("Order", orderSchema);

