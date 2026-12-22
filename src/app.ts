

import cors from "cors";
import express from "express";
import * as helmetModule from "helmet";
import type { RequestHandler } from "express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./config/auth.js";
import { env } from "./config/env.js";
import { healthRouter } from "./routes/health.route.js";
import { authRouter } from "./modules/auth/auth.route.js";
import { categoryRouter } from "./modules/categories/category.route.js";
import { listingRouter } from "./modules/listings/listing.route.js";
import { orderRouter } from "./modules/orders/order.route.js";
import { paymentRouter } from "./modules/payments/payment.route.js";
import { stripeWebhookRouter } from "./modules/payments/payment.webhook.js";
import { reviewRouter } from "./modules/reviews/review.route.js";
import { adminRouter } from "./modules/admin/admin.route.js";
import { aiRouter } from "./modules/ai/ai.route.js";
import { uploadRouter } from "./modules/uploads/upload.route.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.route.js";
import { sellerApplicationRouter } from "./modules/seller-applications/seller-application.route.js";
import { notificationRouter } from "./modules/notifications/notification.route.js";
import { userRouter } from "./modules/users/user.route.js";
import { globalErrorHandler } from "./middlewares/global-error-handler.js";
import { requireAuth } from "./middlewares/require-auth.js";
import { connectDatabase } from "./config/database.js";

export const app = express();

app.disable("x-powered-by");
const helmet = ((helmetModule as unknown as Record<string, unknown>).default ?? helmetModule) as (
  options?: Record<string, unknown>
) => RequestHandler;
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_ORIGIN, credentials: true }));

// Serverless (Vercel) never calls app.listen(), so ensure the database
// connection lazily on the first request that needs it.
app.use(async (request, response, next) => {
  if (request.path === "/api/v1/health" || request.path === "/") {
    next();
    return;
  }
  try {
    await connectDatabase();
    next();
  } catch (error) {
    next(error);
  }
});

// Better Auth must receive the request before express.json() consumes the body.
const betterAuthHandler = toNodeHandler(auth);
app.post("/api/auth/update-user", requireAuth, betterAuthHandler);
app.all("/api/auth/*splat", betterAuthHandler);

app.use("/api/v1/payments/webhooks/stripe", stripeWebhookRouter);

app.use(express.json({ limit: "1mb" }));

app.use("/api/v1/auth", authRouter);
app.use("/api/v1/categories", categoryRouter);
app.use("/api/v1/listings", listingRouter);
app.use("/api/v1/orders", orderRouter);
app.use("/api/v1/payments", paymentRouter);
app.use("/api/v1", reviewRouter);
app.use("/api/v1/admin", adminRouter);
app.use("/api/v1/ai", aiRouter);
app.use("/api/v1/uploads", uploadRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/seller-applications", sellerApplicationRouter);
app.use("/api/v1/notifications", notificationRouter);
app.use("/api/v1/users", userRouter);

app.get("/", (_request, response) => {
  response.json({
    success: true,
    message: "Bechedaw API"
  });
});

app.use("/api/v1/health", healthRouter);

app.use((_request, response) => {
  response.status(404).json({
    success: false,
    message: "Route not found"
  });
});

app.use(globalErrorHandler);

export default app;
