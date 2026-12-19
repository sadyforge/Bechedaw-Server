import { ObjectId } from "mongodb";
import { Types } from "mongoose";
import { mongoDatabase } from "../../config/database.js";
import { ApiError } from "../../utils/api-error.js";
import { ListingModel } from "../listings/listing.model.js";
const MAX_WISHLIST_ITEMS = 200;
function userFilter(userId) {
    return (ObjectId.isValid(userId) ? { _id: new ObjectId(userId) } : { _id: userId });
}
function userCollection() {
    return mongoDatabase.collection("users");
}
async function findUser(userId) {
    return userCollection().findOne(userFilter(userId));
}
function storedIds(user) {
    if (!Array.isArray(user?.wishlist))
        return [];
    // De-duplicate legacy rows so the same listing never appears twice.
    return [...new Set(user.wishlist.filter((id) => typeof id === "string"))];
}
export async function getWishlist(userId, page = 1, limit = 50) {
    const user = await findUser(userId);
    const ids = storedIds(user);
    const total = ids.length;
    const pageIds = ids.slice((page - 1) * limit, page * limit);
    const objectIds = pageIds.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
    const listings = objectIds.length ? await ListingModel.find({ _id: { $in: objectIds } }).lean() : [];
    const byId = new Map(listings.map((listing) => [String(listing._id), listing]));
    const data = pageIds.map((id) => {
        const listing = byId.get(id);
        const reservationStatus = listing?.reservation?.status;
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
export async function addToWishlist(userId, listingId) {
    if (!Types.ObjectId.isValid(listingId))
        throw new ApiError(400, "Invalid listingId");
    const listing = await ListingModel.findOne({ _id: new Types.ObjectId(listingId), removedAt: null }).lean();
    if (!listing)
        throw new ApiError(404, "Listing not found");
    if (listing.status !== "active")
        throw new ApiError(409, "Listing is not available for wishlist");
    const reservationStatus = listing.reservation?.status;
    if (reservationStatus === "active")
        throw new ApiError(409, "Listing is currently reserved");
    const user = await findUser(userId);
    if (!user)
        throw new ApiError(401, "Authenticated user was not found");
    const wishlist = storedIds(user);
    if (wishlist.includes(listingId))
        return { added: false, count: wishlist.length };
    if (wishlist.length >= MAX_WISHLIST_ITEMS)
        throw new ApiError(409, "Wishlist limit reached");
    // $addToSet also guards against a concurrent duplicate add.
    await userCollection().updateOne(userFilter(userId), { $addToSet: { wishlist: listingId } });
    return { added: true, count: wishlist.length + 1 };
}
export async function removeFromWishlist(userId, listingId) {
    const user = await findUser(userId);
    if (!user)
        throw new ApiError(401, "Authenticated user was not found");
    const wishlist = storedIds(user);
    const removed = wishlist.includes(listingId);
    if (removed)
        await userCollection().updateOne(userFilter(userId), { $pull: { wishlist: listingId } });
    return { removed, count: removed ? wishlist.length - 1 : wishlist.length };
}
