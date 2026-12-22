import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireApprovedSeller } from "../../middlewares/require-role.js";
import { requireRole } from "../../middlewares/require-role.js";
import * as service from "./listing.service.js";

const listingInput = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(5000),
  images: z.array(z.url()).min(1).max(10),
  priceMinor: z.number().int().positive(),
  categoryId: z.string().min(1),
  condition: z.enum(["new", "like-new", "used", "refurbished"]),
  location: z.string().trim().min(2).max(120)
});

export const listingRouter = Router();

listingRouter.get("/mine", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try {
    const status = typeof request.query.status === "string" && ["pending", "active", "rejected", "sold", "removed"].includes(request.query.status)
      ? request.query.status as "pending" | "active" | "rejected" | "sold" | "removed"
      : undefined;
    response.json({ success: true, message: "Seller listings returned", data: await service.listSellerListings(request.authUser!.id, status) });
  }
  catch (error) { next(error); }
});

listingRouter.get("/mine/:id", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Seller listing returned", data: await service.getSellerListing(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

listingRouter.get("/", async (request, response, next) => {
  try {
    const result = await service.listPublicListings(request.query as Record<string, unknown>);
    response.json({ success: true, message: "Listings returned", data: result.data, meta: result.meta });
  } catch (error) { next(error); }
});

listingRouter.get("/:id", async (request, response, next) => {
  try { response.json({ success: true, message: "Listing returned", data: await service.getPublicListing(request.params.id) }); }
  catch (error) { next(error); }
});

listingRouter.post("/", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try {
    const input = listingInput.parse(request.body);
    response.status(201).json({ success: true, message: "Listing submitted for approval", data: await service.createListing(request.authUser!.id, input) });
  } catch (error) { next(error); }
});

listingRouter.patch("/:id", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try {
    const input = listingInput.partial().parse(request.body);
    response.json({ success: true, message: "Listing updated", data: await service.updateSellerListing(request.authUser!.id, String(request.params.id), input) });
  } catch (error) { next(error); }
});

listingRouter.patch("/:id/resubmit", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try {
    const input = listingInput.partial().parse(request.body ?? {});
    response.json({ success: true, message: "Listing resubmitted for approval", data: await service.resubmitSellerListing(request.authUser!.id, String(request.params.id), input) });
  } catch (error) { next(error); }
});

listingRouter.delete("/:id", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Listing removed", data: await service.removeSellerListing(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

listingRouter.patch("/:id/approve", requireAuth, requireRole("admin"), async (request, response, next) => {
  try { response.json({ success: true, message: "Listing approved", data: await service.approveListing(String(request.params.id)) }); }
  catch (error) { next(error); }
});

listingRouter.patch("/:id/reject", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const reason = z.object({ reason: z.string().trim().max(500).optional() }).parse(request.body ?? {}).reason;
    response.json({ success: true, message: "Listing rejected", data: await service.rejectListing(String(request.params.id), reason) });
  } catch (error) { next(error); }
});

listingRouter.patch("/:id/feature", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const isFeatured = z.object({ isFeatured: z.boolean() }).parse(request.body).isFeatured;
    response.json({ success: true, message: "Listing feature status updated", data: await service.setFeatured(String(request.params.id), isFeatured) });
  } catch (error) { next(error); }
});

listingRouter.patch("/:id/remove", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const reason = z.object({ reason: z.string().trim().max(500).optional() }).parse(request.body).reason;
    response.json({ success: true, message: "Listing removed by admin", data: await service.adminRemoveListing(String(request.params.id), reason) });
  } catch (error) { next(error); }
});

