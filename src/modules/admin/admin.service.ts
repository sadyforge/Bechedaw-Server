import { mongoDatabase } from "../../config/database.js";
import { CategoryModel } from "../categories/category.model.js";
import { ListingModel } from "../listings/listing.model.js";
import { OrderModel } from "../orders/order.model.js";
import { SellerApplicationModel } from "../seller-applications/seller-application.model.js";

interface MarketplaceUser { _id: string; }

function dateRange(from?: string, to?: string) {
  const createdAt: { $gte?: Date; $lte?: Date } = {};
  if (from) createdAt.$gte = new Date(from);
  if (to) createdAt.$lte = new Date(to);
  return Object.keys(createdAt).length ? { createdAt } : {};
}

export async function overview(from?: string, to?: string) {
  const range = dateRange(from, to);
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const [userCount, sellerCount, listingStats, orderStats, revenueStats, pendingApplications] = await Promise.all([
    users.countDocuments({}),
    users.countDocuments({ role: "seller" }),
    ListingModel.aggregate([{ $match: range }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    OrderModel.aggregate([{ $match: range }, { $group: { _id: "$fulfillmentStatus", count: { $sum: 1 } } }]),
    OrderModel.aggregate([{ $match: { ...range, financialStatus: "paid" } }, { $group: { _id: "$currency", totalAmountMinor: { $sum: "$amountMinor" }, count: { $sum: 1 } } }]),
    SellerApplicationModel.countDocuments({ status: "pending" })
  ]);
  return { userCount, sellerCount, listingStats, orderStats, revenueStats, pendingApplications };
}

export async function revenueTrend(from?: string, to?: string) {
  return OrderModel.aggregate([
    { $match: { ...dateRange(from, to), financialStatus: "paid" } },
    { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, amountMinor: { $sum: "$amountMinor" }, orders: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);
}

export async function listingAnalytics() {
  const [statuses, categories] = await Promise.all([
    ListingModel.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    ListingModel.aggregate([{ $match: { status: { $ne: "removed" } } }, { $group: { _id: "$categoryId", count: { $sum: 1 } } }, { $sort: { count: -1 } }, { $limit: 10 }, { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } }, { $project: { count: 1, category: { $arrayElemAt: ["$category.name", 0] } } }])
  ]);
  return { statuses, categories };
}

export async function listAdminListings() {
  return ListingModel.find().sort({ createdAt: -1 }).limit(100).lean();
}

export async function listAdminUsers() {
  return mongoDatabase.collection<MarketplaceUser>("users").find({}, { projection: { name: 1, email: 1, role: 1, sellerStatus: 1, isBanned: 1, suspensionUntil: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(100).toArray();
}

export async function setUserBan(userId: string, banned: boolean, reason?: string) {
  return mongoDatabase.collection<MarketplaceUser>("users").findOneAndUpdate(
    { _id: userId },
    { $set: { isBanned: banned, ...(banned ? { banReason: reason ?? null, bannedAt: new Date() } : { banReason: null, bannedAt: null }) } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, isBanned: 1, banReason: 1 } }
  );
}

export async function setUserSuspension(userId: string, until: string, reason?: string) {
  return mongoDatabase.collection<MarketplaceUser>("users").findOneAndUpdate(
    { _id: userId },
    { $set: { suspensionUntil: new Date(until), suspensionReason: reason ?? null } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, suspensionUntil: 1, suspensionReason: 1 } }
  );
}

