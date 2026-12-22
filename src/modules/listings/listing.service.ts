import { ListingModel } from "./listing.model.js";
import { ApiError } from "../../utils/api-error.js";
import { CategoryModel } from "../categories/category.model.js";
import { notify } from "../notifications/notification.service.js";
import { Types } from "mongoose";

const conditions = ["new", "like-new", "used", "refurbished"] as const;
const sorts = ["price_asc", "price_desc", "newest", "popular"] as const;
const listingStatuses = ["pending", "active", "rejected", "sold", "removed"] as const;
type ListingStatus = (typeof listingStatuses)[number];

export async function listPublicListings(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page ?? 1));
  const limit = Math.min(50, Math.max(1, Number(query.limit ?? 12)));
  const filter: Record<string, unknown> = { status: "active", removedAt: null };
  if (query.featured === "true") filter.isFeatured = true;

  const search = typeof query.search === "string" ? query.search.trim().slice(0, 120) : "";
  if (search) {
    // Partial, case-insensitive matching across title/description/location/category name.
    // Every typed word must match somewhere, like a typical marketplace search.
    const clauses: Record<string, unknown>[] = [];
    for (const term of search.split(/\s+/).filter(Boolean).slice(0, 6)) {
      const safe = term.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!safe) continue;
      const pattern = new RegExp(safe, "i");
      const matchingCategories = await CategoryModel.find({ name: pattern }).select("_id").lean();
      clauses.push({
        $or: [
          { title: pattern },
          { description: pattern },
          { location: pattern },
          { categoryId: { $in: matchingCategories.map((category) => category._id) } }
        ]
      });
    }
    if (clauses.length) filter.$and = clauses;
  }
  if (typeof query.category === "string" && query.category) filter.categoryId = query.category;
  if (typeof query.condition === "string" && conditions.includes(query.condition as (typeof conditions)[number])) filter.condition = query.condition;
  if (typeof query.location === "string" && query.location.trim()) {
    const safeLocation = query.location.trim().slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.location = { $regex: safeLocation, $options: "i" };
  }
  const minPrice = Number(query.minPrice);
  const maxPrice = Number(query.maxPrice);
  if (Number.isFinite(minPrice) || Number.isFinite(maxPrice)) {
    filter.priceMinor = { ...(Number.isFinite(minPrice) ? { $gte: minPrice } : {}), ...(Number.isFinite(maxPrice) ? { $lte: maxPrice } : {}) };
  }

  const sortKey = sorts.includes(query.sort as (typeof sorts)[number]) ? query.sort : "newest";
  const sort: Record<string, 1 | -1> = sortKey === "price_asc" ? { priceMinor: 1 } : sortKey === "price_desc" ? { priceMinor: -1 } : sortKey === "popular" ? { views: -1, createdAt: -1 } : { createdAt: -1 };
  const [data, total] = await Promise.all([
    ListingModel.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).lean(),
    ListingModel.countDocuments(filter)
  ]);
  const categoryIds = [...new Set(data.map((listing) => String(listing.categoryId)))];
  const categoryDocs = categoryIds.length
    ? await CategoryModel.find({ _id: { $in: categoryIds } }).select("name").lean()
    : [];
  const categoryNames = new Map(categoryDocs.map((category) => [String(category._id), category.name]));
  const enriched = data.map((listing) => ({ ...listing, categoryName: categoryNames.get(String(listing.categoryId)) ?? null }));
  return { data: enriched, meta: { page, limit, total, totalPage: Math.ceil(total / limit) } };
}

export async function getPublicListing(id: string) {
  const listing = await ListingModel.findOneAndUpdate({ _id: id, status: { $in: ["active", "sold"] } }, { $inc: { views: 1 } }, { new: true }).lean();
  if (!listing) throw new ApiError(404, "Listing not found");
  return listing;
}

export async function createListing(sellerId: string, input: { title: string; description: string; images: string[]; priceMinor: number; categoryId: string; condition: string; location: string }) {
  if (!Number.isInteger(input.priceMinor) || input.priceMinor <= 0) throw new ApiError(400, "priceMinor must be a positive integer");
  if (input.images.length < 1 || input.images.length > 10) throw new ApiError(400, "A listing must contain between 1 and 10 images");
  if (!Types.ObjectId.isValid(input.categoryId)) throw new ApiError(400, "Invalid categoryId");
  const category = await CategoryModel.findOne({ _id: input.categoryId, isActive: true }).lean();
  if (!category) throw new ApiError(400, "Category is not active or does not exist");
  return ListingModel.create({ ...input, categoryId: new Types.ObjectId(input.categoryId), condition: input.condition as "new" | "like-new" | "used" | "refurbished", sellerId, currency: "BDT", status: "pending" });
}

export async function listSellerListings(sellerId: string, status?: ListingStatus) {
  // Removed listings are hard-deleted; this also hides any legacy soft-removed rows.
  return ListingModel.find({ sellerId, removedAt: null, ...(status ? { status } : {}) }).sort({ createdAt: -1 }).lean();
}

export async function getSellerListing(sellerId: string, id: string) {
  const listing = await ListingModel.findOne({ _id: id, sellerId }).lean();
  if (!listing) throw new ApiError(404, "Listing not found");
  return listing;
}

export async function updateSellerListing(sellerId: string, id: string, input: Partial<{ title: string; description: string; images: string[]; priceMinor: number; categoryId: string; condition: "new" | "like-new" | "used" | "refurbished"; location: string }>) {
  const listing = await ListingModel.findOne({ _id: id, sellerId });
  if (!listing) throw new ApiError(404, "Listing not found");
  if (listing.status === "sold" || listing.status === "removed") throw new ApiError(409, "This listing cannot be edited");

  if (input.priceMinor !== undefined && (!Number.isInteger(input.priceMinor) || input.priceMinor <= 0)) {
    throw new ApiError(400, "priceMinor must be a positive integer");
  }
  if (input.images && (input.images.length < 1 || input.images.length > 10)) {
    throw new ApiError(400, "A listing must contain between 1 and 10 images");
  }
  if (input.categoryId) {
    if (!Types.ObjectId.isValid(input.categoryId)) throw new ApiError(400, "Invalid categoryId");
    const category = await CategoryModel.findOne({ _id: input.categoryId, isActive: true }).lean();
    if (!category) throw new ApiError(400, "Category is not active or does not exist");
  }

  const criticalFields = ["title", "description", "images", "priceMinor", "categoryId", "condition"];
  const needsModeration = listing.status === "active" && Object.keys(input).some((key) => criticalFields.includes(key));
  Object.assign(listing, { ...input, ...(input.categoryId ? { categoryId: new Types.ObjectId(input.categoryId) } : {}), ...(needsModeration ? { status: "pending", rejectionReason: null } : {}) });
  return listing.save();
}

export async function resubmitSellerListing(sellerId: string, id: string, input: Partial<{ title: string; description: string; images: string[]; priceMinor: number; categoryId: string; condition: "new" | "like-new" | "used" | "refurbished"; location: string }>) {
  const listing = await ListingModel.findOne({ _id: id, sellerId, status: "rejected" });
  if (!listing) throw new ApiError(404, "Rejected listing not found");

  if (input.priceMinor !== undefined && (!Number.isInteger(input.priceMinor) || input.priceMinor <= 0)) {
    throw new ApiError(400, "priceMinor must be a positive integer");
  }
  if (input.images && (input.images.length < 1 || input.images.length > 10)) {
    throw new ApiError(400, "A listing must contain between 1 and 10 images");
  }
  if (input.categoryId) {
    if (!Types.ObjectId.isValid(input.categoryId)) throw new ApiError(400, "Invalid categoryId");
    const category = await CategoryModel.findOne({ _id: input.categoryId, isActive: true }).lean();
    if (!category) throw new ApiError(400, "Category is not active or does not exist");
  }

  Object.assign(listing, { ...input, ...(input.categoryId ? { categoryId: new Types.ObjectId(input.categoryId) } : {}) });
  listing.status = "pending";
  listing.rejectionReason = null;
  listing.publishedAt = null;
  return listing.save();
}

export async function removeSellerListing(sellerId: string, id: string) {
  const listing = await ListingModel.findOne({ _id: id, sellerId }).lean();
  if (!listing) throw new ApiError(404, "Listing not found");
  if (listing.status === "sold") throw new ApiError(409, "Sold listings cannot be removed");
  if (listing.reservation?.status === "active") throw new ApiError(409, "This listing has an active reservation and cannot be removed");
  await ListingModel.deleteOne({ _id: id, sellerId });
  return listing;
}

export async function approveListing(id: string) {
  const listing = await ListingModel.findOne({ _id: id, status: "pending" });
  if (!listing) throw new ApiError(409, "Only pending listings can be approved");
  listing.status = "active";
  listing.publishedAt ??= new Date();
  listing.rejectionReason = null;
  const saved = await listing.save();
  void notify({
    userId: String(listing.sellerId),
    type: "listing_approved",
    title: "Listing approved",
    message: `Your listing "${listing.title}" is now live on the marketplace.`,
    link: "/dashboard/seller?section=listings",
    relatedListingId: String(listing._id)
  });
  return saved;
}

export async function rejectListing(id: string, reason?: string) {
  const listing = await ListingModel.findOne({ _id: id, status: "pending" });
  if (!listing) throw new ApiError(409, "Only pending listings can be rejected");
  listing.status = "rejected";
  listing.rejectionReason = reason?.trim() || null;
  const saved = await listing.save();
  void notify({
    userId: String(listing.sellerId),
    type: "listing_rejected",
    title: "Listing rejected",
    message: `Your listing "${listing.title}" was rejected.${listing.rejectionReason ? ` Reason: ${listing.rejectionReason}` : ""}`,
    link: "/dashboard/seller?section=listings",
    relatedListingId: String(listing._id)
  });
  return saved;
}

export async function setFeatured(id: string, isFeatured: boolean) {
  const listing = await ListingModel.findByIdAndUpdate(id, { isFeatured }, { new: true, runValidators: true }).lean();
  if (!listing) throw new ApiError(404, "Listing not found");
  return listing;
}

export async function adminRemoveListing(id: string, reason?: string) {
  const listing = await ListingModel.findById(id);
  if (!listing) throw new ApiError(404, "Listing not found");
  if (listing.status === "sold") throw new ApiError(409, "Sold listings cannot be removed");
  listing.status = "removed";
  listing.rejectionReason = reason ?? null;
  listing.removedAt = new Date();
  return listing.save();
}

