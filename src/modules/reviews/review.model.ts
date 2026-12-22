import { model, Schema } from "mongoose";

const reviewSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, required: true, unique: true, index: true },
    reviewerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    listingId: { type: Schema.Types.ObjectId, required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5, validate: { validator: Number.isInteger } },
    comment: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
    status: { type: String, enum: ["visible", "hidden"], default: "visible" },
  },
  { timestamps: true, strict: true, collection: "reviews" }
);

reviewSchema.index({ sellerId: 1, createdAt: -1 });
reviewSchema.index({ reviewerId: 1, createdAt: -1 });

export const ReviewModel = model("Review", reviewSchema);

