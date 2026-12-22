import { mongoDatabase } from "../../config/database.js";
import { ObjectId } from "mongodb";
import { CategoryModel } from "../categories/category.model.js";
import { ListingModel } from "../listings/listing.model.js";
import { OrderModel } from "../orders/order.model.js";
import { SellerApplicationModel } from "../seller-applications/seller-application.model.js";
import { PaymentModel } from "../payments/payment.model.js";
import { notify } from "../notifications/notification.service.js";
import { ApiError } from "../../utils/api-error.js";

interface MarketplaceUser {
  _id: string | ObjectId;
  email?: string;
  name?: string;
  image?: string | null;
  role?: string;
  sellerStatus?: string;
  businessName?: string | null;
  businessDescription?: string | null;
  phone?: string | null;
  address?: unknown;
  isBanned?: boolean;
  banReason?: string | null;
  bannedAt?: Date | null;
  suspensionUntil?: Date | null;
  suspensionReason?: string | null;
  createdAt?: Date;
}

function accountStatus(user: Pick<MarketplaceUser, "isBanned" | "suspensionUntil">) {
  if (user.isBanned) return "banned" as const;
  if (user.suspensionUntil && user.suspensionUntil.getTime() > Date.now()) return "suspended" as const;
  return "active" as const;
}

function userIdFilter(userId: string) {
  const ids: Array<string | ObjectId> = [userId];
  if (ObjectId.isValid(userId)) ids.push(new ObjectId(userId));
  return { _id: { $in: ids } };
}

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

export async function sellerApplicationAnalytics(from?: string, to?: string) {
  const reviewedAt: { $gte?: Date; $lte?: Date } = {};
  if (from) reviewedAt.$gte = new Date(from);
  if (to) reviewedAt.$lte = new Date(to);
  const reviewedRange = Object.keys(reviewedAt).length ? { reviewedAt: { $ne: null, ...reviewedAt } } : { reviewedAt: { $ne: null } };
  const [statuses, monthly] = await Promise.all([
    SellerApplicationModel.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    SellerApplicationModel.aggregate([
      { $match: reviewedRange },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$reviewedAt" } },
          approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } }
        }
      },
      { $sort: { _id: 1 } }
    ])
  ]);
  return { statuses, monthly };
}

export async function listAdminListings() {
  return ListingModel.find().sort({ createdAt: -1 }).limit(100).lean();
}

export async function listAdminUsers(filters: { search?: string; status?: "active" | "banned" | "suspended"; page: number; limit: number }) {
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const filter: Record<string, unknown> = { role: "user" };
  const conditions: Record<string, unknown>[] = [];
  if (filters.search) {
    const search = filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    conditions.push({ $or: [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } }
    ] });
  }
  const now = new Date();
  if (filters.status === "banned") {
    conditions.push({ isBanned: true });
  } else if (filters.status === "active") {
    conditions.push(
      { isBanned: { $ne: true } },
      { $or: [{ suspensionUntil: null }, { suspensionUntil: { $exists: false } }, { suspensionUntil: { $lte: now } }] }
    );
  } else if (filters.status === "suspended") {
    conditions.push({ isBanned: { $ne: true } }, { suspensionUntil: { $gt: now } });
  }
  if (conditions.length) filter.$and = conditions;
  const [results, total] = await Promise.all([
    users.find(filter, {
      projection: { name: 1, email: 1, image: 1, role: 1, sellerStatus: 1, isBanned: 1, banReason: 1, bannedAt: 1, suspensionUntil: 1, createdAt: 1 }
    }).sort({ createdAt: -1, _id: -1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit).toArray(),
    users.countDocuments(filter)
  ]);
  const items = results.map((user) => ({
    ...user,
    _id: String(user._id),
    accountStatus: accountStatus(user)
  }));
  return { items, total, page: filters.page, limit: filters.limit, totalPages: Math.ceil(total / filters.limit) };
}

export async function getAdminUser(userId: string) {
  const user = await mongoDatabase.collection<MarketplaceUser>("users").findOne(
    userIdFilter(userId) as never,
    { projection: { name: 1, email: 1, image: 1, phone: 1, address: 1, role: 1, sellerStatus: 1, businessName: 1, businessDescription: 1, isBanned: 1, banReason: 1, bannedAt: 1, suspensionUntil: 1, suspensionReason: 1, createdAt: 1 } }
  );
  if (!user || (user.role !== "user" && !(user.role === "seller" && (user.sellerStatus === "pending" || user.sellerStatus === "approved")))) {
    throw new ApiError(404, "User not found");
  }
  return { ...user, _id: String(user._id), accountStatus: accountStatus(user) };
}

export async function listAdminUserOrders(userId: string, page: number, limit: number) {
  const user = await mongoDatabase.collection<MarketplaceUser>("users").findOne(
    userIdFilter(userId) as never,
    { projection: { role: 1 } }
  );
  if (!user || (user.role !== "user" && user.role !== "seller")) throw new ApiError(404, "User not found");
  const storedUserIds = [...new Set([userId, String(user._id)])];
  const filter = { buyerId: { $in: storedUserIds } };
  const [orders, total] = await Promise.all([
    OrderModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .select("orderNumber amountMinor currency fulfillmentStatus financialStatus createdAt listingSnapshot.title listingSnapshot.description listingSnapshot.images listingSnapshot.priceMinor listingSnapshot.currency")
      .lean(),
    OrderModel.countDocuments(filter)
  ]);
  return { orders, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function listSellerApplications(status?: string) {
  const filter = status ? { status: status as "pending" | "approved" | "rejected" | "withdrawn" } : {};
  return SellerApplicationModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
}

export async function getSellerApplication(applicationId: string) {
  const application = await SellerApplicationModel.findById(applicationId).lean();
  if (!application) throw new ApiError(404, "Seller application not found");
  return application;
}

export async function reviewSellerApplication(applicationId: string, adminId: string, decision: "approved" | "rejected", rejectionReason?: string) {
  const application = await SellerApplicationModel.findById(applicationId).lean();
  if (!application) throw new ApiError(404, "Seller application not found");
  if (application.status !== "pending") throw new ApiError(409, "Seller application has already been reviewed");

  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const nextRole = decision === "approved" ? "seller" : "user";
  const nextSellerStatus = decision === "approved" ? "approved" : "rejected";
  const userUpdate = await users.updateOne(userIdFilter(application.userId) as never, {
    $set: {
      role: nextRole,
      sellerStatus: nextSellerStatus,
      ...(decision === "approved" ? { businessName: application.businessName, businessDescription: application.businessDescription } : {})
    }
  });
  if (userUpdate.matchedCount !== 1) throw new ApiError(404, "Seller applicant account not found");
  const updated = await SellerApplicationModel.findByIdAndUpdate(applicationId as never, { $set: { status: decision, rejectionReason: decision === "rejected" ? rejectionReason ?? null : null, reviewedBy: adminId, reviewedAt: new Date() } }, { new: true }).lean();
  void notify({
    userId: String(application.userId),
    type: decision === "approved" ? "application_approved" : "application_rejected",
    title: decision === "approved" ? "Seller application approved" : "Seller application rejected",
    message: decision === "approved"
      ? `Congratulations! Your seller application for "${application.businessName}" was approved. You can now create listings.`
      : `Your seller application for "${application.businessName}" was rejected.${rejectionReason ? ` Reason: ${rejectionReason}` : ""}`,
    link: decision === "approved" ? "/dashboard/seller" : "/dashboard/user/become-seller",
    relatedApplicationId: String(application._id)
  });
  return updated;
}

export async function setUserBan(userId: string, adminId: string, banned: boolean, reason?: string) {
  const banReason = reason?.trim();
  if (banned && (!banReason || banReason.length > 500)) {
    throw new ApiError(400, "A ban reason between 1 and 500 characters is required");
  }
  if (userId === adminId) throw new ApiError(403, "Administrators cannot change their own account status");
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const existing = await users.findOne(userIdFilter(userId) as never, { projection: { role: 1, isBanned: 1 } });
  if (!existing) throw new ApiError(404, "User not found");
  if (existing.role === "admin") throw new ApiError(403, "Administrator accounts cannot be banned here");
  if (Boolean(existing.isBanned) === banned) {
    throw new ApiError(409, banned ? "User is already banned" : "User is not currently banned");
  }
  const result = await users.findOneAndUpdate(
    { _id: existing._id, role: { $in: ["user", "seller"] }, isBanned: banned ? { $ne: true } : true } as never,
    { $set: { isBanned: banned, ...(banned ? { banReason: banReason ?? null, bannedAt: new Date() } : { banReason: null, bannedAt: null }) } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, isBanned: 1, banReason: 1, bannedAt: 1 } }
  );
  if (!result) throw new ApiError(409, "User account is no longer available");
  return { ...result, _id: String(result._id), accountStatus: accountStatus(result) };
}

export async function promoteUserToSeller(userId: string, adminId: string, businessName: string, businessDescription: string) {
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const user = await users.findOne(userIdFilter(userId) as never, {
    projection: { role: 1, sellerStatus: 1, isBanned: 1, suspensionUntil: 1 }
  });
  if (!user) throw new ApiError(404, "User not found");
  if (user.role !== "user") throw new ApiError(409, "Only regular user accounts can be promoted to seller");
  if (user.sellerStatus === "approved") throw new ApiError(409, "This user already has approved seller status");
  if (user.isBanned || accountStatus(user) === "suspended") {
    throw new ApiError(403, "Restricted accounts cannot be promoted to seller");
  }
  const canonicalUserId = String(user._id);
  if (await SellerApplicationModel.exists({ userId: canonicalUserId, status: "approved" })) {
    throw new ApiError(409, "This user already has an approved seller application");
  }

  const pendingApplication = await SellerApplicationModel.findOne({ userId: canonicalUserId, status: "pending" }).lean();
  let applicationId: string | null = null;
  let applicationData: unknown;
  const reviewedAt = new Date();
  const restoreApplication = async () => {
    if (!applicationId) return;
    if (pendingApplication) {
      await SellerApplicationModel.updateOne(
        { _id: applicationId, status: "approved", reviewedBy: adminId },
        {
          $set: {
            businessName: pendingApplication.businessName,
            businessDescription: pendingApplication.businessDescription,
            status: "pending",
            rejectionReason: pendingApplication.rejectionReason ?? null,
            reviewedBy: pendingApplication.reviewedBy ?? null,
            reviewedAt: pendingApplication.reviewedAt ?? null
          }
        }
      );
    } else {
      await SellerApplicationModel.deleteOne({ _id: applicationId, status: "approved", reviewedBy: adminId });
    }
  };

  try {
    if (pendingApplication) {
      applicationId = String(pendingApplication._id);
      applicationData = await SellerApplicationModel.findOneAndUpdate(
        { _id: applicationId, status: "pending" },
        { $set: { businessName, businessDescription, status: "approved", reviewedBy: adminId, reviewedAt, rejectionReason: null } },
        { new: true }
      ).lean();
      if (!applicationData) throw new ApiError(409, "Seller application was reviewed concurrently");
    } else {
      const newApplication = new SellerApplicationModel({
        userId: canonicalUserId,
        applicationType: "upgrade",
        businessName,
        businessDescription,
        status: "approved",
        reviewedBy: adminId,
        reviewedAt
      });
      applicationId = String(newApplication._id);
      await newApplication.save();
      applicationData = newApplication.toObject();
    }

    const updatedUser = await users.findOneAndUpdate(
      {
        _id: user._id,
        role: "user",
        sellerStatus: { $in: ["none", "rejected", "pending", null] },
        isBanned: { $ne: true },
        $or: [{ suspensionUntil: null }, { suspensionUntil: { $exists: false } }, { suspensionUntil: { $lte: new Date() } }]
      } as never,
      { $set: { role: "seller", sellerStatus: "approved", businessName, businessDescription } },
      {
        returnDocument: "after",
        projection: { name: 1, email: 1, image: 1, phone: 1, address: 1, role: 1, sellerStatus: 1, businessName: 1, businessDescription: 1, isBanned: 1, banReason: 1, bannedAt: 1, suspensionUntil: 1, suspensionReason: 1, createdAt: 1 }
      }
    );
    if (!updatedUser) throw new ApiError(409, "User account became ineligible before seller approval was completed");
    return {
      user: { ...updatedUser, _id: String(updatedUser._id), accountStatus: accountStatus(updatedUser) },
      application: applicationData
    };
  } catch (error) {
    const [currentUser, currentApplication] = applicationId
      ? await Promise.all([
        users.findOne(
          { _id: user._id } as never,
          { projection: { name: 1, email: 1, image: 1, phone: 1, address: 1, role: 1, sellerStatus: 1, businessName: 1, businessDescription: 1, isBanned: 1, banReason: 1, bannedAt: 1, suspensionUntil: 1, suspensionReason: 1, createdAt: 1 } }
        ),
        SellerApplicationModel.findById(applicationId).lean()
      ])
      : [null, null];
    if (currentUser?.role === "seller" && currentUser.sellerStatus === "approved" && currentApplication?.status === "approved") {
      return {
        user: { ...currentUser, _id: String(currentUser._id), accountStatus: accountStatus(currentUser) },
        application: currentApplication
      }
    }
    await restoreApplication();
    if (error instanceof ApiError) throw error;
    if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
      throw new ApiError(409, "This user already has a seller application");
    }
    throw error;
  }
}

async function findManageableAccount(userId: string, adminId: string) {
  if (userId === adminId) throw new ApiError(403, "Administrators cannot change their own account status");
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const existing = await users.findOne(userIdFilter(userId) as never, { projection: { role: 1 } });
  if (!existing) throw new ApiError(404, "User not found");
  if (existing.role === "admin") throw new ApiError(403, "Administrator accounts cannot be modified here");
  return existing;
}

export async function setUserSuspension(userId: string, adminId: string, until: string, reason?: string) {
  const existing = await findManageableAccount(userId, adminId);
  const suspensionUntil = new Date(until);
  if (!Number.isFinite(suspensionUntil.getTime())) throw new ApiError(400, "A valid suspension end date is required");
  return mongoDatabase.collection<MarketplaceUser>("users").findOneAndUpdate(
    { _id: existing._id, role: { $in: ["user", "seller"] } } as never,
    { $set: { suspensionUntil, suspensionReason: reason ?? null } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, sellerStatus: 1, suspensionUntil: 1, suspensionReason: 1 } }
  );
}

export async function clearUserSuspension(userId: string, adminId: string) {
  const existing = await findManageableAccount(userId, adminId);
  return mongoDatabase.collection<MarketplaceUser>("users").findOneAndUpdate(
    { _id: existing._id, role: { $in: ["user", "seller"] } } as never,
    { $set: { suspensionUntil: null, suspensionReason: null } },
    { returnDocument: "after", projection: { name: 1, email: 1, role: 1, sellerStatus: 1, suspensionUntil: 1, suspensionReason: 1 } }
  );
}

export async function listAdminOrders(filters: {
  fulfillmentStatus?: "pending" | "confirmed" | "shipped" | "delivered" | "cancelled";
  financialStatus?: "unpaid" | "paid" | "refunded" | "partial_refund";
  fromDate?: string;
  toDate?: string;
  search?: string;
  orderNumber?: string;
  buyerEmail?: string;
  sellerEmail?: string;
  page?: number;
  limit?: number;
}) {
  const { fulfillmentStatus, financialStatus, fromDate, toDate, search, orderNumber, buyerEmail, sellerEmail } = filters;
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 20;
  const match: Record<string, unknown> = {};

  if (fulfillmentStatus) match.fulfillmentStatus = fulfillmentStatus;
  if (financialStatus) match.financialStatus = financialStatus;
  if (fromDate || toDate) {
    const createdAt: { $gte?: Date; $lt?: Date } = {};
    if (fromDate) createdAt.$gte = new Date(`${fromDate}T00:00:00.000Z`);
    if (toDate) {
      const endDate = new Date(`${toDate}T00:00:00.000Z`);
      endDate.setUTCDate(endDate.getUTCDate() + 1);
      createdAt.$lt = endDate;
    }
    match.createdAt = createdAt;
  }

  const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const findUserIdsByEmail = async (email: string, exact: boolean, includeNames = false) => {
    const pattern = exact ? `^${escapeRegex(email)}$` : escapeRegex(email);
    const emailMatch = { $regex: pattern, $options: "i" };
    const userMatch = includeNames
      ? { $or: [{ email: emailMatch }, { name: emailMatch }, { businessName: emailMatch }] }
      : { email: emailMatch };
    return users.find(userMatch, { projection: { _id: 1 } }).map((user) => String(user._id)).toArray();
  };
  const conditions: Record<string, unknown>[] = [];

  if (orderNumber) conditions.push({ orderNumber: { $regex: escapeRegex(orderNumber), $options: "i" } });
  if (buyerEmail) conditions.push({ buyerId: { $in: await findUserIdsByEmail(buyerEmail, true) } });
  if (sellerEmail) conditions.push({ sellerId: { $in: await findUserIdsByEmail(sellerEmail, true) } });
  if (search) {
    const matchingUserIds = await findUserIdsByEmail(search, false, true);
    conditions.push({
      $or: [
        { orderNumber: { $regex: escapeRegex(search), $options: "i" } },
        { "listingSnapshot.title": { $regex: escapeRegex(search), $options: "i" } },
        { buyerId: { $in: matchingUserIds } },
        { sellerId: { $in: matchingUserIds } }
      ]
    });
  }
  if (conditions.length) match.$and = conditions;

  const skip = (page - 1) * limit;
  const [orders, total] = await Promise.all([
    OrderModel.find(match).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    OrderModel.countDocuments(match)
  ]);

  return { orders, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function listAdminTransactions(filters: {
  status?: "pending" | "paid" | "failed" | "refunded";
  provider?: "stripe";
  fromDate?: string;
  toDate?: string;
  orderNumber?: string;
  buyerEmail?: string;
  page?: number;
  limit?: number;
}) {
  const { status, provider, fromDate, toDate, orderNumber, buyerEmail } = filters;
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 20;
  const paymentMatch: Record<string, unknown> = {};
  const createdAt: { $gte?: Date; $lt?: Date } = {};
  if (status) paymentMatch.status = status;
  if (provider) paymentMatch.provider = provider;
  if (fromDate) createdAt.$gte = new Date(`${fromDate}T00:00:00.000Z`);
  if (toDate) {
    const endDate = new Date(`${toDate}T00:00:00.000Z`);
    endDate.setUTCDate(endDate.getUTCDate() + 1);
    createdAt.$lt = endDate;
  }
  if (Object.keys(createdAt).length) paymentMatch.createdAt = createdAt;

  const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const orderConditions: Record<string, unknown>[] = [];
  if (orderNumber) orderConditions.push({ orderNumber: { $regex: escapeRegex(orderNumber), $options: "i" } });
  if (buyerEmail) {
    const users = mongoDatabase.collection<MarketplaceUser>("users");
    const matchingUsers = await users.find(
      { email: { $regex: `^${escapeRegex(buyerEmail)}$`, $options: "i" } },
      { projection: { _id: 1 } }
    ).toArray();
    orderConditions.push({ buyerId: { $in: matchingUsers.map((user) => String(user._id)) } });
  }
  if (orderConditions.length) {
    const matchingOrders = await OrderModel.find(orderConditions.length === 1 ? orderConditions[0] : { $and: orderConditions })
      .select("_id")
      .lean();
    paymentMatch.orderId = { $in: matchingOrders.map((order) => order._id) };
  }

  const skip = (page - 1) * limit;
  const [payments, total] = await Promise.all([
    PaymentModel.find(paymentMatch).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    PaymentModel.countDocuments(paymentMatch)
  ]);
  const orders = await OrderModel.find({ _id: { $in: payments.map((payment) => payment.orderId) } })
    .select("orderNumber buyerId sellerId buyerSnapshot sellerSnapshot")
    .lean();
  const ordersById = new Map(orders.map((order) => [String(order._id), order]));
  const relatedUserIds = [...new Set(orders.flatMap((order) => [order.buyerId, order.sellerId]))];
  const users = relatedUserIds.length
    ? await mongoDatabase.collection<MarketplaceUser>("users").find(
      { _id: { $in: relatedUserIds.map((id) => ObjectId.isValid(id) ? new ObjectId(id) : id) } } as never,
      { projection: { name: 1, email: 1, businessName: 1 } }
    ).toArray()
    : [];
  const usersById = new Map(users.map((user) => [String(user._id), user]));
  const transactions = payments.map((payment) => {
    const order = ordersById.get(String(payment.orderId));
    const buyer = order ? usersById.get(order.buyerId) : undefined;
    const seller = order ? usersById.get(order.sellerId) : undefined;
    return {
      transactionId: payment.transactionId,
      orderNumber: order?.orderNumber ?? null,
      buyer: order ? {
        name: buyer?.name ?? order.buyerSnapshot?.name ?? null,
        email: buyer?.email ?? null
      } : null,
      seller: order ? {
        name: seller?.name ?? order.sellerSnapshot?.name ?? null,
        email: seller?.email ?? null,
        businessName: seller?.businessName ?? order.sellerSnapshot?.businessName ?? null
      } : null,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      provider: payment.provider,
      status: payment.status,
      createdAt: payment.createdAt
    };
  });

  return { transactions, total, page, limit, totalPages: Math.ceil(total / limit) };
}

export async function getOrderDetailsForAdmin(orderId: string) {
  const order = await OrderModel.findById(orderId).lean();
  if (!order) throw new ApiError(404, "Order not found");

  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const [buyer, seller, listing, payment] = await Promise.all([
    users.findOne(ObjectId.isValid(order.buyerId) ? { _id: new ObjectId(order.buyerId) } : { _id: order.buyerId }, { projection: { name: 1, email: 1 } }),
    users.findOne(ObjectId.isValid(order.sellerId) ? { _id: new ObjectId(order.sellerId) } : { _id: order.sellerId }, { projection: { name: 1, email: 1, businessName: 1 } }),
    ListingModel.findById(order.listingId).lean(),
    PaymentModel.findOne({ orderId: order._id }).lean()
  ]);

  return {
    order,
    buyer: buyer ? { id: String(buyer._id), name: buyer.name, email: buyer.email } : null,
    seller: seller ? { id: String(seller._id), name: seller.name, email: seller.email, businessName: seller.businessName } : null,
    listing: listing ?? order.listingSnapshot,
    payment
  };
}

const PAID_FINANCIAL_STATUSES = ["paid", "partial_refund", "refunded"];
const sellerScope = {
  $or: [
    { role: "seller" },
    { sellerStatus: { $in: ["pending", "approved", "rejected"] } }
  ]
};

function sellerKeys(user: { _id: string | ObjectId }) {
  return [...new Set([String(user._id)])];
}

export async function listAdminSellers(filters: { search?: string; status?: "all" | "pending" | "approved" | "rejected" | "suspended" | "banned"; page: number; limit: number }) {
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const conditions: Record<string, unknown>[] = [sellerScope];
  const now = new Date();
  if (filters.status === "pending") conditions.push({ sellerStatus: "pending" });
  else if (filters.status === "approved") conditions.push({ sellerStatus: "approved" });
  else if (filters.status === "rejected") conditions.push({ sellerStatus: "rejected" });
  else if (filters.status === "suspended") conditions.push({ isBanned: { $ne: true }, suspensionUntil: { $gt: now } });
  else if (filters.status === "banned") conditions.push({ isBanned: true });
  if (filters.search) {
    const search = filters.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    conditions.push({ $or: [
      { name: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { businessName: { $regex: search, $options: "i" } }
    ] });
  }
  const filter = conditions.length > 1 ? { $and: conditions } : sellerScope;
  const [results, total] = await Promise.all([
    users.find(filter as never, {
      projection: { name: 1, email: 1, image: 1, role: 1, sellerStatus: 1, businessName: 1, isBanned: 1, banReason: 1, bannedAt: 1, suspensionUntil: 1, suspensionReason: 1, createdAt: 1 }
    }).sort({ createdAt: -1, _id: -1 }).skip((filters.page - 1) * filters.limit).limit(filters.limit).toArray(),
    users.countDocuments(filter as never)
  ]);

  const keys = [...new Set(results.flatMap((user) => sellerKeys(user)))];
  const [listingStats, orderStats, pendingApplications] = keys.length ? await Promise.all([
    ListingModel.aggregate([{ $match: { sellerId: { $in: keys } } }, { $group: { _id: { seller: "$sellerId", status: "$status" }, count: { $sum: 1 } } }]),
    OrderModel.aggregate([{ $match: { sellerId: { $in: keys } } }, { $group: { _id: "$sellerId", totalOrders: { $sum: 1 }, revenueMinor: { $sum: { $cond: [{ $in: ["$financialStatus", PAID_FINANCIAL_STATUSES] }, "$amountMinor", 0] } } } }]),
    SellerApplicationModel.find({ userId: { $in: keys }, status: "pending" }).select("userId").lean()
  ]) : [[], [], []];

  const listingsBySeller = new Map<string, Map<string, number>>();
  for (const row of listingStats as Array<{ _id: { seller: string; status: string }; count: number }>) {
    const byStatus = listingsBySeller.get(row._id.seller) ?? new Map<string, number>();
    byStatus.set(row._id.status, row.count);
    listingsBySeller.set(row._id.seller, byStatus);
  }
  const ordersBySeller = new Map((orderStats as Array<{ _id: string; totalOrders: number; revenueMinor: number }>).map((row) => [row._id, row]));
  const pendingAppByUser = new Map((pendingApplications as unknown as Array<{ _id: unknown; userId: string }>).map((app) => [app.userId, String(app._id)]));

  const items = results.map((user) => {
    const key = String(user._id);
    const byStatus = listingsBySeller.get(key);
    const orders = ordersBySeller.get(key);
    const listingCount = byStatus ? [...byStatus.values()].reduce((sum, count) => sum + count, 0) : 0;
    return {
      ...user,
      _id: key,
      accountStatus: accountStatus(user),
      totalListings: listingCount,
      activeListings: byStatus?.get("active") ?? 0,
      totalOrdersReceived: orders?.totalOrders ?? 0,
      totalRevenueMinor: orders?.revenueMinor ?? 0,
      pendingApplicationId: pendingAppByUser.get(key) ?? null
    };
  });
  return { items, total, page: filters.page, limit: filters.limit, totalPages: Math.ceil(total / filters.limit) };
}

export async function getAdminSeller(userId: string) {
  const users = mongoDatabase.collection<MarketplaceUser>("users");
  const user = await users.findOne(userIdFilter(userId) as never, {
    projection: { name: 1, email: 1, image: 1, phone: 1, address: 1, role: 1, sellerStatus: 1, businessName: 1, businessDescription: 1, isBanned: 1, banReason: 1, bannedAt: 1, suspensionUntil: 1, suspensionReason: 1, createdAt: 1 }
  });
  if (!user) throw new ApiError(404, "Seller not found");
  const isSellerAccount = user.role === "seller" || ["pending", "approved", "rejected"].includes(user.sellerStatus ?? "");
  if (!isSellerAccount) throw new ApiError(404, "Seller not found");

  const keys = sellerKeys(user);
  const [applications, listingStats, orderStats, recentListings, recentOrders] = await Promise.all([
    SellerApplicationModel.find({ userId: { $in: keys } }).sort({ createdAt: -1 }).limit(10).lean(),
    ListingModel.aggregate([{ $match: { sellerId: { $in: keys } } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    OrderModel.aggregate([
      { $match: { sellerId: { $in: keys } } },
      { $group: {
        _id: null,
        totalOrders: { $sum: 1 },
        revenueMinor: { $sum: { $cond: [{ $in: ["$financialStatus", PAID_FINANCIAL_STATUSES] }, "$amountMinor", 0] } },
        deliveredOrders: { $sum: { $cond: [{ $eq: ["$fulfillmentStatus", "delivered"] }, 1, 0] } }
      } }
    ]),
    ListingModel.find({ sellerId: { $in: keys } }).sort({ createdAt: -1 }).limit(10)
      .select("title status priceMinor currency condition location createdAt").lean(),
    OrderModel.find({ sellerId: { $in: keys } }).sort({ createdAt: -1 }).limit(10)
      .select("orderNumber amountMinor currency fulfillmentStatus financialStatus createdAt listingSnapshot.title buyerSnapshot.name")
      .lean()
  ]);

  const byStatus: Record<string, number> = {};
  let totalListings = 0;
  for (const row of listingStats as Array<{ _id: string; count: number }>) {
    byStatus[row._id] = row.count;
    totalListings += row.count;
  }
  const sales = (orderStats as Array<{ totalOrders: number; revenueMinor: number; deliveredOrders: number }>)[0];

  return {
    user: { ...user, _id: String(user._id), accountStatus: accountStatus(user) },
    applications,
    listings: { total: totalListings, byStatus, recent: recentListings },
    sales: {
      totalOrders: sales?.totalOrders ?? 0,
      revenueMinor: sales?.revenueMinor ?? 0,
      deliveredOrders: sales?.deliveredOrders ?? 0,
      recentOrders
    }
  };
}

