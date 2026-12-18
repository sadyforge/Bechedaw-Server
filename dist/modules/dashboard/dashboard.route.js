import { Router } from "express";
import { requireAuth } from "../../middlewares/require-auth.js";
import { getDashboardOverview } from "./dashboard.service.js";
export const dashboardRouter = Router();
dashboardRouter.get("/overview", requireAuth, async (request, response, next) => {
    try {
        const user = request.authUser;
        response.json({ success: true, message: "Dashboard overview returned", data: await getDashboardOverview(user.id, user.role, user.sellerStatus) });
    }
    catch (error) {
        next(error);
    }
});
