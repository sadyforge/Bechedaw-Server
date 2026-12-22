import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireBuyerCapability } from "../../middlewares/require-role.js";
import * as service from "./payment.service.js";
import * as refundService from "./refund.service.js";
import { requireRole } from "../../middlewares/require-role.js";

export const paymentRouter = Router();

paymentRouter.post("/checkout-session", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const input = z.object({ orderId: z.string().min(1), idempotencyKey: z.string().trim().min(8).max(200) }).parse(request.body);
    response.status(201).json({ success: true, message: "Stripe Checkout Session created", data: await service.createCheckoutSession(request.authUser!.id, input.orderId, input.idempotencyKey) });
  } catch (error) { next(error); }
});

paymentRouter.post("/verify-session", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const input = z.object({ sessionId: z.string().trim().min(1).max(255) }).parse(request.body);
    response.json({ success: true, message: "Payment verification completed", data: await service.verifyCheckoutSession(request.authUser!.id, input.sessionId) });
  } catch (error) { next(error); }
});

paymentRouter.get("/order/:orderId", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try { response.json({ success: true, message: "Payment history returned", data: await service.getPaymentForOrder(request.authUser!.id, String(request.params.orderId)) }); }
  catch (error) { next(error); }
});

paymentRouter.post("/:paymentId/refund-request", requireAuth, requireBuyerCapability, async (request, response, next) => {
  try {
    const reason = z.object({ reason: z.string().trim().min(1).max(500) }).parse(request.body).reason;
    response.status(201).json({ success: true, message: "Refund request submitted", data: await refundService.requestRefund(request.authUser!.id, String(request.params.paymentId), reason) });
  } catch (error) { next(error); }
});

paymentRouter.get("/admin/all", requireAuth, requireRole("admin"), async (_request, response, next) => {
  try { response.json({ success: true, message: "Payments returned", data: await service.listAllPayments() }); }
  catch (error) { next(error); }
});

paymentRouter.post("/admin/:paymentId/refund-approve", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const reason = z.object({ reason: z.string().trim().max(500).optional() }).parse(request.body).reason;
    response.json({ success: true, message: "Refund processed", data: await refundService.approveRefund(request.authUser!.id, String(request.params.paymentId), reason) });
  } catch (error) { next(error); }
});

paymentRouter.post("/admin/:paymentId/refund-reject", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const reason = z.object({ reason: z.string().trim().min(1).max(500) }).parse(request.body).reason;
    response.json({ success: true, message: "Refund rejected", data: await refundService.rejectRefund(request.authUser!.id, String(request.params.paymentId), reason) });
  } catch (error) { next(error); }
});

paymentRouter.post("/admin/:paymentId/refund-confirm", requireAuth, requireRole("admin"), async (request, response, next) => {
  try {
    const reference = z.object({ confirmationReference: z.string().trim().min(1).max(255) }).parse(request.body).confirmationReference;
    response.json({ success: true, message: "Manual refund confirmed", data: await refundService.confirmManualRefund(request.authUser!.id, String(request.params.paymentId), reference) });
  } catch (error) { next(error); }
});

