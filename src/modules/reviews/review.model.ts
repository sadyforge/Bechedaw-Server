import { model, Schema } from "mongoose";

const reviewSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, required: true, unique: true, index: true },
    reviewerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    listingId: { type: Schema.Types.ObjectId, required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5, validate: { validator: Number.isInteger } },
    comment: { type: String, trim: true, maxlength: 1000, default: null },
    status: { type: String, enum: ["visible", "hidden"], default: "visible" },
    hiddenReason: { type: String, maxlength: 500, default: null }
  },
  { timestamps: true, strict: true, collection: "reviews" }
);

export const ReviewModel = model("Review", reviewSchema);

