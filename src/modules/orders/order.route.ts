import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireApprovedSeller, requireBuyerCapability, requireRole } from "../../middlewares/require-role.js";
import * as service from "./order.service.js";

const checkoutSchema = z.object({
  listingId: z.string().min(1),
  shippingAddress: z.object({
    fullName: z.string().trim().max(100).optional(),
    line1: z.string().trim().min(1).max(160),
    line2: z.string().trim().max(160).optional(),
    city: z.string().trim().min(1).max(80),
    division: z.string().trim().max(80).optional(),
    postalCode: z.string().trim().max(20).optional(),
    country: z.string().length(2).default("BD")
  }),
  idempotencyKey: z.string().trim().min(8).max(200)
});

export const orderRouter = Router();

orderRouter.post("/checkout", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const input = checkoutSchema.parse(request.body);
    const result = await service.createCheckoutIntent(request.authUser!.id, input.listingId, input.shippingAddress, input.idempotencyKey);
    response.status(result.reused ? 200 : 201).json({ success: true, message: result.reused ? "Existing checkout returned" : "Checkout intent created", data: result });
  } catch (error) { next(error); }
});

orderRouter.get("/", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try { response.json({ success: true, message: "Orders returned", data: await service.getBuyerOrders(request.authUser!.id) }); }
  catch (error) { next(error); }
});

orderRouter.get("/sales", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Sales returned", data: await service.listSellerSales(request.authUser!.id) }); }
  catch (error) { next(error); }
});

orderRouter.get("/sales/analytics", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Seller sales analytics returned", data: await service.getSellerSalesAnalytics(request.authUser!.id) }); }
  catch (error) { next(error); }
});

orderRouter.get("/sales/:id", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Seller order returned", data: await service.getOrderForSeller(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

orderRouter.get("/admin/all", requireAuth, requireRole("admin"), async (_request, response, next) => {
  try { response.json({ success: true, message: "All orders returned", data: await service.listAllOrders() }); }
  catch (error) { next(error); }
});

orderRouter.patch("/:id/ship", requireAuth, requireApprovedSeller, async (request, response, next) => {
  try { response.json({ success: true, message: "Order marked shipped", data: await service.shipOrder(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

orderRouter.patch("/:id/deliver", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try { response.json({ success: true, message: "Order marked delivered", data: await service.deliverOrder(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

orderRouter.patch("/admin/:id/cancel", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const input = z.object({ reason: z.string().trim().min(1).max(500) }).parse(request.body);
    response.json({ success: true, message: "Order cancelled by admin", data: await service.cancelOrderByAdmin(request.authUser!.id, String(request.params.id), input.reason) });
  } catch (error) { next(error); }
});

orderRouter.get("/:id/receipt", requireAuth, async (request, response, next) => {
  try {
    const isAdmin = request.authUser?.role === "admin";
    response.json({ success: true, message: "Order receipt returned", data: await service.getOrderReceipt(request.authUser!.id, isAdmin, String(request.params.id)) });
  } catch (error) { next(error); }
});

orderRouter.get("/:id", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try { response.json({ success: true, message: "Order returned", data: await service.getOrderForBuyer(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

orderRouter.patch("/:id/cancel", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const input = z.object({ reason: z.string().trim().min(1).max(500) }).parse(request.body);
    response.json({ success: true, message: "Order cancelled", data: await service.cancelOrder(request.authUser!.id, String(request.params.id), input.reason) });
  } catch (error) { next(error); }
});

