import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireRole } from "../../middlewares/require-role.js";
import * as service from "./admin.service.js";
export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole("admin"));
adminRouter.get("/stats/overview", async (request, response, next) => {
    try {
        response.json({ success: true, message: "Admin overview returned", data: await service.overview(typeof request.query.from === "string" ? request.query.from : undefined, typeof request.query.to === "string" ? request.query.to : undefined) });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.get("/stats/revenue", async (request, response, next) => {
    try {
        response.json({ success: true, message: "Revenue trend returned", data: await service.revenueTrend(typeof request.query.from === "string" ? request.query.from : undefined, typeof request.query.to === "string" ? request.query.to : undefined) });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.get("/stats/listings", async (_request, response, next) => {
    try {
        response.json({ success: true, message: "Listing analytics returned", data: await service.listingAnalytics() });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.get("/listings", async (_request, response, next) => {
    try {
        response.json({ success: true, message: "Admin listings returned", data: await service.listAdminListings() });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.get("/users", async (_request, response, next) => {
    try {
        response.json({ success: true, message: "Admin users returned", data: await service.listAdminUsers() });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.get("/seller-applications", async (request, response, next) => {
    try {
        response.json({ success: true, message: "Seller applications returned", data: await service.listSellerApplications(typeof request.query.status === "string" ? request.query.status : undefined) });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.patch("/seller-applications/:id/approve", async (request, response, next) => {
    try {
        response.json({ success: true, message: "Seller approved", data: await service.reviewSellerApplication(String(request.params.id), request.authUser.id, "approved") });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.patch("/seller-applications/:id/reject", async (request, response, next) => {
    try {
        const input = z.object({ reason: z.string().trim().max(500).optional() }).parse(request.body ?? {});
        response.json({ success: true, message: "Seller application rejected", data: await service.reviewSellerApplication(String(request.params.id), request.authUser.id, "rejected", input.reason || undefined) });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.patch("/users/:id/ban", async (request, response, next) => {
    try {
        const input = z.object({ reason: z.string().trim().max(500).optional() }).parse(request.body);
        response.json({ success: true, message: "User banned", data: await service.setUserBan(String(request.params.id), true, input.reason) });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.patch("/users/:id/unban", async (request, response, next) => {
    try {
        response.json({ success: true, message: "User unbanned", data: await service.setUserBan(String(request.params.id), false) });
    }
    catch (error) {
        next(error);
    }
});
adminRouter.patch("/users/:id/suspend", async (request, response, next) => {
    try {
        const input = z.object({ until: z.iso.datetime(), reason: z.string().trim().max(500).optional() }).parse(request.body);
        response.json({ success: true, message: "User suspended", data: await service.setUserSuspension(String(request.params.id), input.until, input.reason) });
    }
    catch (error) {
        next(error);
    }
});
