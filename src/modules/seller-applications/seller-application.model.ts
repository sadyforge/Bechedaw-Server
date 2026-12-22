import { model, Schema } from "mongoose";

const documentRefSchema = new Schema(
  {
    provider: { type: String, required: true },
    assetId: { type: String, required: true },
    storagePath: { type: String, required: true },
    resourceType: { type: String, required: true },
    originalName: { type: String, required: true, maxlength: 255 },
    mimeType: { type: String, required: true, maxlength: 100 },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadedAt: { type: Date, default: null }
  },
  { _id: false, strict: true }
);

const sellerApplicationSchema = new Schema(
  {
    userId: { type: String, required: true },
    applicationType: { type: String, enum: ["sell_registration", "upgrade"], default: "upgrade" },
    businessName: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    businessDescription: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    documentRef: { type: documentRefSchema, default: null },
    status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending", index: true },
    rejectionReason: { type: String, maxlength: 500, default: null },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null }
  },
  { timestamps: true, strict: true, collection: "sellerApplications" }
);

sellerApplicationSchema.index({ userId: 1, createdAt: -1 });
sellerApplicationSchema.index({ status: 1, createdAt: -1 });
sellerApplicationSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { status: "pending" } });

export const SellerApplicationModel = model("SellerApplication", sellerApplicationSchema);

