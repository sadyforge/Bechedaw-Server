import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireRole, requireBuyerCapability } from "../../middlewares/require-role.js";
import * as service from "./review.service.js";
export const reviewRouter = Router();
reviewRouter.post("/orders/:orderId/review", requireAuth, requireBuyerCapability, async (request, response, next) => {
    try {
        const input = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }).parse(request.body);
        response.status(201).json({ success: true, message: "Review submitted", data: await service.createReview(request.authUser.id, String(request.params.orderId), input.rating, input.comment) });
    }
    catch (error) {
        next(error);
    }
});
reviewRouter.get("/listings/:listingId", async (request, response, next) => {
    try {
        response.json({ success: true, message: "Listing reviews returned", data: await service.listListingReviews(String(request.params.listingId)) });
    }
    catch (error) {
        next(error);
    }
});
reviewRouter.get("/sellers/:sellerId", async (request, response, next) => {
    try {
        response.json({ success: true, message: "Seller reviews returned", data: await service.listSellerReviews(String(request.params.sellerId)) });
    }
    catch (error) {
        next(error);
    }
});
reviewRouter.get("/users/me", requireAuth, requireBuyerCapability, async (request, response, next) => {
    try {
        response.json({ success: true, message: "Reviews returned", data: await service.listOwnReviews(request.authUser.id) });
    }
    catch (error) {
        next(error);
    }
});
reviewRouter.get("/admin/reviews", requireAuth, requireRole("admin"), async (_request, response, next) => {
    try {
        response.json({ success: true, message: "All reviews returned", data: await service.listAllReviews() });
    }
    catch (error) {
        next(error);
    }
});
reviewRouter.patch("/admin/reviews/:id/hide", requireAuth, requireRole("admin"), async (request, response, next) => {
    try {
        const reason = z.object({ reason: z.string().trim().min(1).max(500) }).parse(request.body).reason;
        response.json({ success: true, message: "Review hidden", data: await service.setReviewVisibility(String(request.params.id), "hidden", reason) });
    }
    catch (error) {
        next(error);
    }
});
reviewRouter.patch("/admin/reviews/:id/restore", requireAuth, requireRole("admin"), async (request, response, next) => {
    try {
        response.json({ success: true, message: "Review restored", data: await service.setReviewVisibility(String(request.params.id), "visible") });
    }
    catch (error) {
        next(error);
    }
});
