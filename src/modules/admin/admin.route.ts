import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireRole } from "../../middlewares/require-role.js";
import * as service from "./admin.service.js";
import * as orderService from "../orders/order.service.js";
import * as paymentService from "../payments/payment.service.js";

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));

const adminOrderQuerySchema = z.object({
  fulfillmentStatus: z.enum(["pending", "confirmed", "shipped", "delivered", "cancelled"]).optional(),
  financialStatus: z.enum(["unpaid", "paid", "refunded", "partial_refund"]).optional(),
  fromDate: z.iso.date().optional(),
  toDate: z.iso.date().optional(),
  search: z.string().trim().max(120).optional(),
  orderNumber: z.string().trim().max(100).optional(),
  buyerEmail: z.string().trim().pipe(z.email().max(254)).optional(),
  sellerEmail: z.string().trim().pipe(z.email().max(254)).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).strict().superRefine((query, context) => {
  if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
    context.addIssue({ code: "custom", path: ["toDate"], message: "toDate must be on or after fromDate" });
  }
});
const adminOrderParamsSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "id must be a valid ObjectId") });
const adminUserParamsSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/, "id must be a valid user ID") });
const adminUserQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(["active", "banned", "suspended"]).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).strict();
const adminSellerPromotionSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  businessDescription: z.string().trim().min(10).max(1000)
}).strict();
const adminSellerQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(["all", "pending", "approved", "rejected", "suspended", "banned"]).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).strict();
const adminEmptyUserBodySchema = z.object({}).strict();
const adminUserBanSchema = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const adminCancelSchema = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
const adminTransactionQuerySchema = z.object({
  status: z.enum(["pending", "paid", "failed", "refunded"]).optional(),
  provider: z.enum(["stripe"]).optional(),
  fromDate: z.iso.date().optional(),
  toDate: z.iso.date().optional(),
  orderNumber: z.string().trim().min(1).max(100).optional(),
  buyerEmail: z.string().trim().min(1).max(254).pipe(z.email()).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).strict().superRefine((query, context) => {
  if (query.fromDate && query.toDate && query.fromDate > query.toDate) {
    context.addIssue({ code: "custom", path: ["toDate"], message: "toDate must be on or after fromDate" });
  }
});

adminRouter.get("/stats/overview", async (request, response, next) => {
  try { response.json({ success: true, message: "Admin overview returned", data: await service.overview(typeof request.query.from === "string" ? request.query.from : undefined, typeof request.query.to === "string" ? request.query.to : undefined) }); }
  catch (error) { next(error); }
});

adminRouter.get("/stats/revenue", async (request, response, next) => {
  try { response.json({ success: true, message: "Revenue trend returned", data: await service.revenueTrend(typeof request.query.from === "string" ? request.query.from : undefined, typeof request.query.to === "string" ? request.query.to : undefined) }); }
  catch (error) { next(error); }
});

adminRouter.get("/stats/seller-applications", async (request, response, next) => {
  try { response.json({ success: true, message: "Seller application analytics returned", data: await service.sellerApplicationAnalytics(typeof request.query.from === "string" ? request.query.from : undefined, typeof request.query.to === "string" ? request.query.to : undefined) }); }
  catch (error) { next(error); }
});

adminRouter.get("/stats/listings", async (_request, response, next) => {
  try { response.json({ success: true, message: "Listing analytics returned", data: await service.listingAnalytics() }); }
  catch (error) { next(error); }
});

adminRouter.get("/orders", async (request, response, next) => {
  try {
    const filters = adminOrderQuerySchema.parse(request.query);
    response.json({ success: true, message: "Admin orders returned", data: await service.listAdminOrders(filters) });
  } catch (error) { next(error); }
});

adminRouter.get("/transactions", async (request, response, next) => {
  try {
    const filters = adminTransactionQuerySchema.parse(request.query);
    response.json({ success: true, message: "Admin transactions returned", data: await service.listAdminTransactions(filters) });
  } catch (error) { next(error); }
});

adminRouter.get("/orders/:id", async (request, response, next) => {
  try {
    const { id } = adminOrderParamsSchema.parse({ id: String(request.params.id) });
    response.json({ success: true, message: "Admin order details returned", data: await service.getOrderDetailsForAdmin(id) });
  } catch (error) { next(error); }
});

adminRouter.patch("/orders/:id/cancel", async (request, response, next) => {
  try {
    const { id } = adminOrderParamsSchema.parse({ id: String(request.params.id) });
    const { reason } = adminCancelSchema.parse(request.body);
    response.json({ success: true, message: "Order cancelled by admin", data: await orderService.cancelOrderByAdmin(request.authUser!.id, id, reason) });
  } catch (error) { next(error); }
});

adminRouter.get("/listings", async (_request, response, next) => {
  try { response.json({ success: true, message: "Admin listings returned", data: await service.listAdminListings() }); }
  catch (error) { next(error); }
});

adminRouter.get("/users", async (request, response, next) => {
  try {
    const filters = adminUserQuerySchema.parse(request.query);
    const data = await service.listAdminUsers(filters);
    response.json({
      success: true,
      message: "Admin users returned",
      data,
      meta: { total: data.total, page: data.page, limit: data.limit, totalPages: data.totalPages }
    });
  }
  catch (error) { next(error); }
});

adminRouter.get("/users/:id", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    response.json({ success: true, message: "Admin user details returned", data: await service.getAdminUser(id) });
  } catch (error) { next(error); }
});

adminRouter.get("/users/:id/orders", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    const query = adminUserQuerySchema.pick({ page: true, limit: true }).parse(request.query);
    const data = await service.listAdminUserOrders(id, query.page, query.limit);
    response.json({
      success: true,
      message: "Admin user orders returned",
      data,
      meta: { total: data.total, page: data.page, limit: data.limit, totalPages: data.totalPages }
    });
  } catch (error) { next(error); }
});

adminRouter.patch("/users/:id/promote", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    const input = adminSellerPromotionSchema.parse(request.body);
    response.json({
      success: true,
      message: "User promoted and approved as seller",
      data: await service.promoteUserToSeller(id, request.authUser!.id, input.businessName, input.businessDescription)
    });
  } catch (error) { next(error); }
});

adminRouter.get("/seller-applications", async (request, response, next) => {
  try { response.json({ success: true, message: "Seller applications returned", data: await service.listSellerApplications(typeof request.query.status === "string" ? request.query.status : undefined) }); }
  catch (error) { next(error); }
});

adminRouter.get("/seller-applications/:id", async (request, response, next) => {
  try { response.json({ success: true, message: "Seller application returned", data: await service.getSellerApplication(String(request.params.id)) }); }
  catch (error) { next(error); }
});

adminRouter.patch("/seller-applications/:id/approve", async (request, response, next) => {
  try { response.json({ success: true, message: "Seller approved", data: await service.reviewSellerApplication(String(request.params.id), request.authUser!.id, "approved") }); }
  catch (error) { next(error); }
});

adminRouter.patch("/seller-applications/:id/reject", async (request, response, next) => {
  try { const input = z.object({ reason: z.string().trim().max(500).optional() }).parse(request.body ?? {}); response.json({ success: true, message: "Seller application rejected", data: await service.reviewSellerApplication(String(request.params.id), request.authUser!.id, "rejected", input.reason || undefined) }); }
  catch (error) { next(error); }
});

adminRouter.post("/payments/:paymentId/reconcile", async (request, response, next) => {
  try { response.json({ success: true, message: "Payment reconciled", data: await paymentService.reconcilePayment(String(request.params.paymentId)) }); }
  catch (error) { next(error); }
});

adminRouter.patch("/users/:id/ban", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    const input = adminUserBanSchema.parse(request.body);
    response.json({ success: true, message: "User banned", data: await service.setUserBan(id, request.authUser!.id, true, input.reason) });
  }
  catch (error) { next(error); }
});

adminRouter.patch("/users/:id/unban", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    adminEmptyUserBodySchema.parse(request.body ?? {});
    response.json({ success: true, message: "User unbanned", data: await service.setUserBan(id, request.authUser!.id, false) });
  }
  catch (error) { next(error); }
});

adminRouter.get("/sellers", async (request, response, next) => {
  try {
    const filters = adminSellerQuerySchema.parse(request.query);
    const data = await service.listAdminSellers(filters);
    response.json({
      success: true,
      message: "Admin sellers returned",
      data,
      meta: { total: data.total, page: data.page, limit: data.limit, totalPages: data.totalPages }
    });
  }
  catch (error) { next(error); }
});

adminRouter.get("/sellers/:id", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    response.json({ success: true, message: "Admin seller details returned", data: await service.getAdminSeller(id) });
  } catch (error) { next(error); }
});

adminRouter.patch("/users/:id/suspend", async (request, response, next) => {
  try { const input = z.object({ until: z.iso.datetime(), reason: z.string().trim().max(500).optional() }).parse(request.body); response.json({ success: true, message: "User suspended", data: await service.setUserSuspension(String(request.params.id), request.authUser!.id, input.until, input.reason) }); }
  catch (error) { next(error); }
});

adminRouter.patch("/users/:id/unsuspend", async (request, response, next) => {
  try {
    const { id } = adminUserParamsSchema.parse({ id: String(request.params.id) });
    adminEmptyUserBodySchema.parse(request.body ?? {});
    response.json({ success: true, message: "User suspension cleared", data: await service.clearUserSuspension(id, request.authUser!.id) });
  }
  catch (error) { next(error); }
});

