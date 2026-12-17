import { ApiError } from "../../utils/api-error.js";
import { OrderModel } from "../orders/order.model.js";
import { ReviewModel } from "./review.model.js";

export async function createReview(reviewerId: string, orderId: string, rating: number, comment?: string) {
  const order = await OrderModel.findOne({ _id: orderId, buyerId: reviewerId, fulfillmentStatus: "delivered", financialStatus: "paid" }).lean();
  if (!order) throw new ApiError(409, "Only paid delivered orders can be reviewed");
  const existing = await ReviewModel.findOne({ orderId });
  if (existing) throw new ApiError(409, "This order already has a review");
  return ReviewModel.create({ orderId, reviewerId, sellerId: order.sellerId, listingId: order.listingId, rating, comment: comment ?? null, status: "visible" });
}

export async function listListingReviews(listingId: string) {
  return ReviewModel.find({ listingId, status: "visible" }).sort({ createdAt: -1 }).lean();
}

export async function listSellerReviews(sellerId: string) {
  return ReviewModel.find({ sellerId, status: "visible" }).sort({ createdAt: -1 }).lean();
}

export async function listOwnReviews(reviewerId: string) {
  return ReviewModel.find({ reviewerId }).sort({ createdAt: -1 }).lean();
}

export async function listAllReviews() {
  return ReviewModel.find().sort({ createdAt: -1 }).lean();
}

export async function setReviewVisibility(id: string, status: "visible" | "hidden", reason?: string) {
  const review = await ReviewModel.findByIdAndUpdate(id, { status, hiddenReason: status === "hidden" ? reason ?? null : null }, { new: true, runValidators: true }).lean();
  if (!review) throw new ApiError(404, "Review not found");
  return review;
}

