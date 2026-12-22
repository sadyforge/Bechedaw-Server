import { ObjectId } from "mongodb";
import { Types } from "mongoose";
import { mongoDatabase } from "../../config/database.js";
import { ApiError } from "../../utils/api-error.js";
import { ListingModel } from "../listings/listing.model.js";

const MAX_WISHLIST_ITEMS = 200;

interface WishlistUserDocument {
  _id: string | ObjectId;
  wishlist?: string[];
}

function userFilter(userId: string) {
  return (ObjectId.isValid(userId) ? { _id: new ObjectId(userId) } : { _id: userId }) as never;
}

function userCollection() {
  return mongoDatabase.collection<WishlistUserDocument>("users");
}

async function findUser(userId: string) {
  return userCollection().findOne(userFilter(userId));
}

function storedIds(user: WishlistUserDocument | null): string[] {
  if (!Array.isArray(user?.wishlist)) return [];
  // De-duplicate legacy rows so the same listing never appears twice.
  return [...new Set(user.wishlist.filter((id): id is string => typeof id === "string"))];
}

export type WishlistItemDTO = {
  _id: string;
  title: string;
  description: string;
  images: string[];
  priceMinor: number;
  currency: string;
  condition: string | null;
  location: string;
  status: string;
  available: boolean;
};

export async function getWishlist(userId: string, page = 1, limit = 50) {
  const user = await findUser(userId);
  const ids = storedIds(user);
  const total = ids.length;
  const pageIds = ids.slice((page - 1) * limit, page * limit);
  const objectIds = pageIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const listings = objectIds.length ? await ListingModel.find({ _id: { $in: objectIds } }).lean() : [];
  const byId = new Map(listings.map((listing) => [String(listing._id), listing]));

  const data: WishlistItemDTO[] = pageIds.map((id) => {
    const listing = byId.get(id);
    const reservationStatus = (listing?.reservation as { status?: string } | null | undefined)?.status;
    const available = Boolean(listing && listing.status === "active" && !listing.removedAt && reservationStatus !== "active");
    return {
      _id: id,
      title: listing?.title ?? "Unavailable listing",
      description: listing?.description ?? "",
      images: listing?.images ?? [],
      priceMinor: listing?.priceMinor ?? 0,
      currency: listing?.currency ?? "BDT",
      condition: listing?.condition ?? null,
      location: listing?.location ?? "",
      status: listing?.status ?? "deleted",
      available
    };
  });

  return { data, count: total, meta: { page, limit, total, totalPage: Math.ceil(total / limit) } };
}

export async function addToWishlist(userId: string, listingId: string) {
  if (!Types.ObjectId.isValid(listingId)) throw new ApiError(400, "Invalid listingId");
  const listing = await ListingModel.findOne({ _id: new Types.ObjectId(listingId), removedAt: null }).lean();
  if (!listing) throw new ApiError(404, "Listing not found");
  if (listing.status !== "active") throw new ApiError(409, "Listing is not available for wishlist");
  const reservationStatus = (listing.reservation as { status?: string } | null | undefined)?.status;
  if (reservationStatus === "active") throw new ApiError(409, "Listing is currently reserved");

  const user = await findUser(userId);
  if (!user) throw new ApiError(401, "Authenticated user was not found");
  const wishlist = storedIds(user);
  if (wishlist.includes(listingId)) return { added: false, count: wishlist.length };

  if (wishlist.length >= MAX_WISHLIST_ITEMS) throw new ApiError(409, "Wishlist limit reached");
  // $addToSet also guards against a concurrent duplicate add.
  await userCollection().updateOne(userFilter(userId), { $addToSet: { wishlist: listingId } });
  return { added: true, count: wishlist.length + 1 };
}

interface ProfileUserDocument extends WishlistUserDocument {
  name?: string;
  email?: string;
  image?: string | null;
  phone?: string | null;
  address?: unknown;
  role?: string;
  sellerStatus?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const PROFILE_FIELDS = "name email image phone address role sellerStatus createdAt updatedAt";

export async function getProfile(userId: string) {
  const user = await userCollection().findOne(userFilter(userId), { projection: { _id: 1, ...Object.fromEntries(PROFILE_FIELDS.split(" ").map((f) => [f, 1])) } as never });
  if (!user) throw new ApiError(404, "User not found");
  const doc = user as unknown as ProfileUserDocument;
  return {
    id: String(doc._id),
    name: doc.name ?? null,
    email: doc.email ?? null,
    image: doc.image ?? null,
    phone: doc.phone ?? null,
    address: doc.address ?? null,
    role: doc.role ?? "user",
    sellerStatus: doc.sellerStatus ?? "none",
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null
  };
}

export async function updateProfile(userId: string, input: { name?: string; image?: string | null; phone?: string | null; address?: unknown }) {
  const update: Record<string, unknown> = {};
  if (input.name !== undefined) update.name = input.name;
  if (input.image !== undefined) update.image = input.image;
  if (input.phone !== undefined) update.phone = input.phone;
  if (input.address !== undefined) update.address = input.address;
  if (Object.keys(update).length === 0) throw new ApiError(400, "At least one profile field must be provided");

  const result = await userCollection().findOneAndUpdate(
    userFilter(userId),
    { $set: update },
    { returnDocument: "after", projection: { _id: 1, ...Object.fromEntries(PROFILE_FIELDS.split(" ").map((f) => [f, 1])) } as never }
  );
  if (!result) throw new ApiError(404, "User not found");
  const doc = result as unknown as ProfileUserDocument;
  return {
    id: String(doc._id),
    name: doc.name ?? null,
    email: doc.email ?? null,
    image: doc.image ?? null,
    phone: doc.phone ?? null,
    address: doc.address ?? null,
    role: doc.role ?? "user",
    sellerStatus: doc.sellerStatus ?? "none",
    createdAt: doc.createdAt ?? null,
    updatedAt: doc.updatedAt ?? null
  };
}

export async function removeFromWishlist(userId: string, listingId: string) {
  const user = await findUser(userId);
  if (!user) throw new ApiError(401, "Authenticated user was not found");
  const wishlist = storedIds(user);
  const removed = wishlist.includes(listingId);
  if (removed) await userCollection().updateOne(userFilter(userId), { $pull: { wishlist: listingId } });
  return { removed, count: removed ? wishlist.length - 1 : wishlist.length };
}
