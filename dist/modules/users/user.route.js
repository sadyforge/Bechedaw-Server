import { Router } from "express";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireBuyerCapability } from "../../middlewares/require-role.js";
import * as service from "./user.service.js";
export const userRouter = Router();
userRouter.get("/me/wishlist", requireAuth, requireBuyerCapability, async (request, response, next) => {
    try {
        const page = Math.max(1, Number(request.query.page ?? 1));
        const limit = Math.min(200, Math.max(1, Number(request.query.limit ?? 50)));
        const result = await service.getWishlist(request.authUser.id, page, limit);
        response.json({ success: true, message: "Wishlist returned", data: result.data, meta: result.meta, count: result.count });
    }
    catch (error) {
        next(error);
    }
});
userRouter.post("/me/wishlist/:listingId", requireAuth, requireBuyerCapability, async (request, response, next) => {
    try {
        const result = await service.addToWishlist(request.authUser.id, String(request.params.listingId));
        response.status(result.added ? 201 : 200).json({
            success: true,
            message: result.added ? "Added to wishlist" : "Already in wishlist",
            data: result
        });
    }
    catch (error) {
        next(error);
    }
});
userRouter.delete("/me/wishlist/:listingId", requireAuth, requireBuyerCapability, async (request, response, next) => {
    try {
        const result = await service.removeFromWishlist(request.authUser.id, String(request.params.listingId));
        response.json({ success: true, message: result.removed ? "Removed from wishlist" : "Not in wishlist", data: result });
    }
    catch (error) {
        next(error);
    }
});
