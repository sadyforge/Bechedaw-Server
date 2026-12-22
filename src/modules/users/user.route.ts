import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireBuyerCapability } from "../../middlewares/require-role.js";
import * as service from "./user.service.js";

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  image: z.url().max(1000).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  address: z.union([z.string().max(500), z.record(z.string(), z.unknown())]).nullable().optional()
}).strict().refine((input) => Object.keys(input).length > 0, {
  message: "At least one profile field must be provided"
});

export const userRouter = Router();

userRouter.get("/me", requireAuth, async (request, response, next) => {
  try {
    response.json({ success: true, message: "Profile returned", data: await service.getProfile(request.authUser!.id) });
  } catch (error) { next(error); }
});

userRouter.patch("/me", requireAuth, async (request, response, next) => {
  try {
    const input = profileUpdateSchema.parse(request.body);
    response.json({ success: true, message: "Profile updated", data: await service.updateProfile(request.authUser!.id, input) });
  } catch (error) { next(error); }
});

userRouter.get("/me/wishlist", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const page = Math.max(1, Number(request.query.page ?? 1));
    const limit = Math.min(200, Math.max(1, Number(request.query.limit ?? 50)));
    const result = await service.getWishlist(request.authUser!.id, page, limit);
    response.json({ success: true, message: "Wishlist returned", data: result.data, meta: result.meta, count: result.count });
  } catch (error) { next(error); }
});

userRouter.post("/me/wishlist/:listingId", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const result = await service.addToWishlist(request.authUser!.id, String(request.params.listingId));
    response.status(result.added ? 201 : 200).json({
      success: true,
      message: result.added ? "Added to wishlist" : "Already in wishlist",
      data: result
    });
  } catch (error) { next(error); }
});

userRouter.delete("/me/wishlist/:listingId", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const result = await service.removeFromWishlist(request.authUser!.id, String(request.params.listingId));
    response.json({ success: true, message: result.removed ? "Removed from wishlist" : "Not in wishlist", data: result });
  } catch (error) { next(error); }
});
