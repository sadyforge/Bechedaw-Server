import { model, Schema } from "mongoose";

const refundSchema = new Schema(
  {
    refundId: String,
    amountMinor: { type: Number, min: 1 },
    currency: String,
    status: { type: String, enum: ["requested", "approved", "rejected", "confirmed", "processing", "succeeded", "failed"] },
    reason: { type: String, maxlength: 500 },
    requestedBy: String,
    decidedBy: String,
    requestedAt: Date,
    decidedAt: Date,
    confirmedAt: Date,
    processingAt: Date,
    attempts: { type: Number, min: 0, default: 0 },
    stripeStatus: { type: String, maxlength: 50 },
    lastError: { type: String, maxlength: 500 },
    gatewayResponse: Schema.Types.Mixed
  },
  { _id: false, strict: true }
);

const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, required: true },
    transactionId: { type: String, default: null },
    provider: { type: String, enum: ["stripe"], required: true, default: "stripe" },
    providerSessionId: { type: String, default: null },
    idempotencyKey: { type: String, required: true },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: "BDT", uppercase: true },
    method: { type: String, default: null },
    status: { type: String, enum: ["pending", "paid", "failed", "refunded"], default: "pending", index: true },
    paidAt: { type: Date, default: null },
    failureReason: { type: String, default: null, maxlength: 500 },
    gatewayResponse: { type: Schema.Types.Mixed, default: null },
    verifiedAt: { type: Date, default: null },
    refund: { type: refundSchema, default: null }
  },
  { timestamps: true, strict: true, collection: "payments" }
);

paymentSchema.index({ provider: 1, idempotencyKey: 1 }, { unique: true });
paymentSchema.index({ provider: 1, transactionId: 1 }, { unique: true, partialFilterExpression: { transactionId: { $type: "string" } } });
paymentSchema.index({ provider: 1, providerSessionId: 1 }, { unique: true, partialFilterExpression: { providerSessionId: { $type: "string" } } });
paymentSchema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { status: "paid" } });
paymentSchema.index({ "refund.status": 1 }, { partialFilterExpression: { "refund.status": { $exists: true } } });

export const PaymentModel = model("Payment", paymentSchema);

