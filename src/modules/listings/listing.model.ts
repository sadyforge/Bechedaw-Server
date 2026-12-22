import { model, Schema } from "mongoose";

const reservationSchema = new Schema(
  {
    reservationId: { type: String, required: true },
    buyerId: { type: String, required: true },
    orderIntentId: { type: String, default: null },
    status: { type: String, enum: ["active", "expired", "released", "converted"], required: true },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, required: true },
    releasedAt: { type: Date, default: null }
  },
  { _id: false, strict: true }
);

const listingSchema = new Schema(
  {
    sellerId: { type: String, required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, required: true, trim: true, minlength: 20, maxlength: 5000 },
    images: { type: [String], required: true, default: [] },
    priceMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, required: true, default: "BDT", uppercase: true },
    condition: { type: String, enum: ["new", "like-new", "used", "refurbished"], required: true },
    location: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    status: { type: String, enum: ["pending", "active", "rejected", "sold", "removed"], default: "pending", index: true },
    rejectionReason: { type: String, default: null, maxlength: 500 },
    isFeatured: { type: Boolean, default: false },
    views: { type: Number, default: 0, min: 0 },
    reservation: { type: reservationSchema, default: null },
    publishedAt: { type: Date, default: null },
    removedAt: { type: Date, default: null }
  },
  { timestamps: true, strict: true, collection: "listings" }
);

listingSchema.index({ status: 1, categoryId: 1, priceMinor: 1, createdAt: -1 });
listingSchema.index({ status: 1, categoryId: 1, createdAt: -1 });
listingSchema.index({ status: 1, condition: 1, categoryId: 1, createdAt: -1 });
listingSchema.index({ status: 1, location: 1, createdAt: -1 });
listingSchema.index({ status: 1, views: 1, createdAt: -1 });
listingSchema.index({ isFeatured: 1, status: 1, createdAt: -1 });
listingSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
listingSchema.index({ "reservation.status": 1, "reservation.expiresAt": 1 }, { partialFilterExpression: { "reservation.status": "active" } });
listingSchema.index({ location: 1, condition: 1 });
listingSchema.index({ title: "text", description: "text" });

export const ListingModel = model("Listing", listingSchema);

