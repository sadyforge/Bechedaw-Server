import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireBuyerCapability } from "../../middlewares/require-role.js";
import * as service from "./payment.service.js";
export const paymentRouter = Router();
paymentRouter.post("/checkout-session", requireAuth, requireBuyerCapability, async (request, response, next) => {
    try {
        const input = z.object({ orderId: z.string().min(1), idempotencyKey: z.string().trim().min(8).max(200) }).parse(request.body);
        response.status(201).json({ success: true, message: "Stripe Checkout Session created", data: await service.createCheckoutSession(request.authUser.id, input.orderId, input.idempotencyKey) });
    }
    catch (error) {
        next(error);
    }
});
