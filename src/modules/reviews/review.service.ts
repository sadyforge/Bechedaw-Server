import { ObjectId } from "mongodb";
import { Types } from "mongoose";
import { mongoDatabase } from "../../config/database.js";
import { ApiError } from "../../utils/api-error.js";
import { ListingModel } from "../listings/listing.model.js";
import { OrderModel } from "../orders/order.model.js";
import { ReviewModel } from "./review.model.js";

type ReviewInput = { rating: number; comment: string };
type ReviewRecord = {
  _id: Types.ObjectId;
  orderId: Types.ObjectId;
  reviewerId: string;
  sellerId: string;
  listingId: Types.ObjectId;
  rating: number;
  comment: string;
  status: "visible" | "hidden";
  createdAt: Date;
  updatedAt: Date;
};
type ReviewStats = { averageRating: number; totalReviews: number; ratingCounts: Record<1 | 2 | 3 | 4 | 5, number> };

function userIdQuery(ids: string[]) {
  const values: Array<string | ObjectId> = [];
  for (const id of ids) {
    values.push(id);
    if (/^[a-f\d]{24}$/i.test(id)) values.push(new ObjectId(id));
  }
  return { _id: { $in: values } };
}

async function enrichReviews(reviews: ReviewRecord[]) {
  if (reviews.length === 0) return [];
  const orderIds = reviews.map((review) => review.orderId);
  const listingIds = reviews.map((review) => review.listingId);
  const userIds = [...new Set(reviews.flatMap((review) => [review.reviewerId, review.sellerId]))];
  const [orders, listings, users] = await Promise.all([
    OrderModel.find({ _id: { $in: orderIds } }).select("_id listingSnapshot.title").lean(),
    ListingModel.find({ _id: { $in: listingIds } }).select("_id title").lean(),
    mongoDatabase.collection<{ _id: string | ObjectId; name?: string; image?: string; businessName?: string }>("users")
      .find(userIdQuery(userIds), { projection: { name: 1, image: 1, businessName: 1 } }).toArray()
  ]);
  const orderTitles = new Map(orders.map((order) => [String(order._id), order.listingSnapshot?.title]));
  const listingTitles = new Map(listings.map((listing) => [String(listing._id), listing.title]));
  const usersById = new Map(users.map((user) => [String(user._id), user]));
  return reviews.map((review) => ({
    ...review,
    listingName: listingTitles.get(String(review.listingId)) ?? orderTitles.get(String(review.orderId)) ?? "Listing",
    reviewer: usersById.get(review.reviewerId) ? {
      id: review.reviewerId,
      name: usersById.get(review.reviewerId)?.name ?? "Buyer",
      image: usersById.get(review.reviewerId)?.image ?? null
    } : { id: review.reviewerId, name: "Buyer", image: null },
    seller: usersById.get(review.sellerId) ? {
      id: review.sellerId,
      name: usersById.get(review.sellerId)?.name ?? "Seller",
      businessName: usersById.get(review.sellerId)?.businessName ?? null
    } : { id: review.sellerId, name: "Seller", businessName: null }
  }));
}

async function getVisibleStats(match: Record<string, unknown> = {}): Promise<ReviewStats> {
  const [result] = await ReviewModel.aggregate([
    { $match: { ...match, status: "visible" } },
    {
      $group: {
        _id: null,
        totalReviews: { $sum: 1 },
        averageRating: { $avg: "$rating" },
        oneStar: { $sum: { $cond: [{ $eq: ["$rating", 1] }, 1, 0] } },
        twoStars: { $sum: { $cond: [{ $eq: ["$rating", 2] }, 1, 0] } },
        threeStars: { $sum: { $cond: [{ $eq: ["$rating", 3] }, 1, 0] } },
        fourStars: { $sum: { $cond: [{ $eq: ["$rating", 4] }, 1, 0] } },
        fiveStars: { $sum: { $cond: [{ $eq: ["$rating", 5] }, 1, 0] } }
      }
    }
  ]);
  return {
    averageRating: result?.averageRating ?? 0,
    totalReviews: result?.totalReviews ?? 0,
    ratingCounts: {
      1: result?.oneStar ?? 0,
      2: result?.twoStars ?? 0,
      3: result?.threeStars ?? 0,
      4: result?.fourStars ?? 0,
      5: result?.fiveStars ?? 0
    }
  };
}

export async function createReview(reviewerId: string, orderId: string, input: ReviewInput) {
  if (!Types.ObjectId.isValid(orderId)) throw new ApiError(404, "Order not found");
  const order = await OrderModel.findOne({
    _id: orderId,
    buyerId: reviewerId,
    fulfillmentStatus: "delivered",
    financialStatus: "paid"
  }).lean();
  if (!order) throw new ApiError(409, "Only paid delivered orders owned by you can be reviewed");
  if (order.sellerId === reviewerId) throw new ApiError(403, "Sellers cannot review their own orders");
  try {
    return await ReviewModel.create({
      orderId: order._id,
      reviewerId,
      sellerId: order.sellerId,
      listingId: order.listingId,
      rating: input.rating,
      comment: input.comment,
      status: "visible"
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      throw new ApiError(409, "This order already has a review");
    }
    throw error;
  }
}

export async function updateOwnReview(reviewerId: string, id: string, input: ReviewInput) {
  if (!Types.ObjectId.isValid(id)) throw new ApiError(404, "Review not found");
  const review = await ReviewModel.findOneAndUpdate(
    { _id: id, reviewerId },
    { $set: { rating: input.rating, comment: input.comment } },
    { new: true, runValidators: true }
  ).lean();
  if (!review) throw new ApiError(404, "Review not found");
  return review;
}

export async function listListingReviews(listingId: string) {
  if (!Types.ObjectId.isValid(listingId)) throw new ApiError(404, "Listing not found");
  const match = { listingId: new Types.ObjectId(listingId) };
  const [reviews, stats] = await Promise.all([
    ReviewModel.find({ ...match, status: "visible" }).sort({ createdAt: -1 }).lean(),
    getVisibleStats(match)
  ]);
  return { items: await enrichReviews(reviews), stats };
}

export async function listPublicTestimonials() {
  const reviews = await ReviewModel.find({ status: "visible" }).sort({ createdAt: -1 }).limit(6).lean();
  const enriched = await enrichReviews(reviews);
  return enriched.map((review) => ({
    _id: String(review._id),
    rating: review.rating,
    comment: review.comment,
    listingName: review.listingName,
    reviewer: { name: review.reviewer.name, image: review.reviewer.image }
  }));
}

export async function listSellerReviews(sellerId: string) {
  const match = { sellerId };
  const [reviews, stats] = await Promise.all([
    ReviewModel.find({ ...match, status: "visible" }).sort({ createdAt: -1 }).lean(),
    getVisibleStats(match)
  ]);
  return { items: await enrichReviews(reviews), stats };
}

export async function listOwnReviews(reviewerId: string) {
  const reviews = await ReviewModel.find({ reviewerId }).sort({ createdAt: -1 }).lean();
  return enrichReviews(reviews);
}

export async function listAllReviews(filters: {
  status?: "visible" | "hidden";
  sellerId?: string;
  rating?: number;
  page: number;
  limit: number;
}) {
  const filter = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.sellerId ? { sellerId: filters.sellerId } : {}),
    ...(filters.rating ? { rating: filters.rating } : {})
  };
  const [reviews, total, overall, visible, hidden] = await Promise.all([
    ReviewModel.find(filter).sort({ createdAt: -1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit).lean(),
    ReviewModel.countDocuments(filter),
    ReviewModel.countDocuments({}),
    ReviewModel.countDocuments({ status: "visible" }),
    ReviewModel.countDocuments({ status: "hidden" })
  ]);
  return {
    items: await enrichReviews(reviews),
    totals: { overall, visible, hidden },
    page: filters.page,
    limit: filters.limit,
    total,
    totalPage: Math.ceil(total / filters.limit)
  };
}

export async function setReviewVisibility(id: string, status: "visible" | "hidden") {
  if (!Types.ObjectId.isValid(id)) throw new ApiError(404, "Review not found");
  const review = await ReviewModel.findByIdAndUpdate(id, { status }, { new: true, runValidators: true }).lean();
  if (!review) throw new ApiError(404, "Review not found");
  return review;
}
