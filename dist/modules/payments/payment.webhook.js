import express, { Router } from "express";
import Stripe from "stripe";
import { env } from "../../config/env.js";
import { handleStripeEvent } from "./payment.service.js";
export const stripeWebhookRouter = Router();
stripeWebhookRouter.post("/", express.raw({ type: "application/json" }), async (request, response) => {
    if (!env.STRIPE_WEBHOOK_SECRET) {
        response.status(503).json({ success: false, message: "Stripe webhook is not configured" });
        return;
    }
    try {
        const stripe = new Stripe(env.STRIPE_SECRET_KEY ?? "");
        const signature = request.header("stripe-signature");
        if (!signature) {
            response.status(400).json({ success: false, message: "Missing Stripe signature" });
            return;
        }
        const event = stripe.webhooks.constructEvent(request.body, signature, env.STRIPE_WEBHOOK_SECRET);
        const result = await handleStripeEvent(event);
        response.status(200).json({ received: true, data: result });
    }
    catch (error) {
        console.error("Stripe webhook processing failed:", error instanceof Error ? error.message : error);
        response.status(400).json({ success: false, message: "Invalid or unprocessed Stripe webhook" });
    }
});
