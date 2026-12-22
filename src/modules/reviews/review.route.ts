import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireRole, requireBuyerCapability, requireApprovedSeller } from "../../middlewares/require-role.js";
import * as service from "./review.service.js";

export const reviewRouter = Router();

reviewRouter.get("/testimonials", async (_request, response, next) => {
  try { response.json({ success: true, message: "Testimonials returned", data: await service.listPublicTestimonials() }); }
  catch (error) { next(error); }
});

reviewRouter.post("/orders/:orderId/review", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const input = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().min(10).max(1000) }).strict().parse(request.body);
    response.status(201).json({ success: true, message: "Review submitted", data: await service.createReview(request.authUser!.id, String(request.params.orderId), input) });
  } catch (error) { next(error); }
});

reviewRouter.patch("/reviews/:id", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const input = z.object({ rating: z.number().int().min(1).max(5), comment: z.string().trim().min(10).max(1000) }).strict().parse(request.body);
    response.json({ success: true, message: "Review updated", data: await service.updateOwnReview(request.authUser!.id, String(request.params.id), input) });
  } catch (error) { next(error); }
});

reviewRouter.get("/listings/:listingId/reviews", async (request, response, next) => {
  try { response.json({ success: true, message: "Listing reviews returned", data: await service.listListingReviews(String(request.params.listingId)) }); }
  catch (error) { next(error); }
});

reviewRouter.get("/sellers/me/reviews", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Seller reviews returned", data: await service.listSellerReviews(request.authUser!.id) }); }
  catch (error) { next(error); }
});

reviewRouter.get("/sellers/:sellerId/reviews", async (request, response, next) => {
  try { response.json({ success: true, message: "Seller reviews returned", data: await service.listSellerReviews(String(request.params.sellerId)) }); }
  catch (error) { next(error); }
});

reviewRouter.get("/users/me/reviews", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try { response.json({ success: true, message: "Reviews returned", data: await service.listOwnReviews(request.authUser!.id) }); }
  catch (error) { next(error); }
});

reviewRouter.get("/admin/reviews", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const input = z.object({
      status: z.enum(["visible", "hidden"]).optional(),
      sellerId: z.string().trim().min(1).optional(),
      rating: z.coerce.number().int().min(1).max(5).optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20)
    }).strict().parse(request.query);
    response.json({ success: true, message: "All reviews returned", data: await service.listAllReviews(input) });
  }
  catch (error) { next(error); }
});

reviewRouter.patch("/admin/reviews/:id/hide", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    z.object({}).strict().parse(request.body ?? {});
    response.json({ success: true, message: "Review hidden", data: await service.setReviewVisibility(String(request.params.id), "hidden") });
  } catch (error) { next(error); }
});

reviewRouter.patch("/admin/reviews/:id/restore", requireAuth, requireRole("admin"), async (request, response, next) => {
  try { response.json({ success: true, message: "Review restored", data: await service.setReviewVisibility(String(request.params.id), "visible") }); }
  catch (error) { next(error); }
});

