import { mongoDatabase } from "../../config/database.js";
import { ObjectId } from "mongodb";
import { ListingModel } from "../listings/listing.model.js";
import { OrderModel } from "../orders/order.model.js";

interface DashboardUser { _id: string; wishlist?: string[]; [key: string]: unknown; }

export async function getDashboardOverview(userId: string, role: string, sellerStatus: string) {
  const [user, buyerOrders, buyerPaid, recentOrders] = await Promise.all([
    mongoDatabase.collection<DashboardUser>("users").findOne((ObjectId.isValid(userId) ? { _id: new ObjectId(userId) } : { _id: userId }) as never, { projection: { name: 1, email: 1, image: 1, phone: 1, address: 1, role: 1, sellerStatus: 1, businessName: 1, businessDescription: 1, wishlist: 1 } }),
    OrderModel.countDocuments({ buyerId: userId }),
    OrderModel.aggregate([{ $match: { buyerId: userId, financialStatus: { $in: ["paid", "partial_refund", "refunded"] } } }, { $group: { _id: null, amountMinor: { $sum: "$amountMinor" } } }]),
    OrderModel.find({ buyerId: userId }).sort({ createdAt: -1 }).limit(5).select("orderNumber amountMinor currency fulfillmentStatus financialStatus listingSnapshot.title createdAt").lean()
  ]);

  const result: Record<string, unknown> = {
    profile: user,
    buyer: { totalOrders: buyerOrders, totalSpentMinor: buyerPaid[0]?.amountMinor ?? 0, wishlistCount: Array.isArray(user?.wishlist) ? user.wishlist.length : 0 },
    recentOrders
  };

  if (role === "seller" && sellerStatus === "approved") {
    const [listingStats, sales, revenue] = await Promise.all([
      ListingModel.aggregate([{ $match: { sellerId: userId } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
      OrderModel.countDocuments({ sellerId: userId }),
      OrderModel.aggregate([{ $match: { sellerId: userId, financialStatus: { $in: ["paid", "partial_refund", "refunded"] } } }, { $group: { _id: null, amountMinor: { $sum: "$amountMinor" } } }])
    ]);
    result.seller = { listingStats, totalOrdersReceived: sales, totalRevenueMinor: revenue[0]?.amountMinor ?? 0 };
  }

  if (role === "admin") {
    const [users, sellers, listings, orders, revenue] = await Promise.all([
      mongoDatabase.collection("users").countDocuments({}),
      mongoDatabase.collection("users").countDocuments({ role: "seller" }),
      ListingModel.countDocuments({}),
      OrderModel.countDocuments({}),
      OrderModel.aggregate([{ $match: { financialStatus: { $in: ["paid", "partial_refund", "refunded"] } } }, { $group: { _id: null, amountMinor: { $sum: "$amountMinor" } } }])
    ]);
    result.admin = { totalUsers: users, totalSellers: sellers, totalListings: listings, totalOrders: orders, totalRevenueMinor: revenue[0]?.amountMinor ?? 0 };
  }

  return result;
}
