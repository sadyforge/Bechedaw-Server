import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import * as service from "./notification.service.js";

export const notificationRouter = Router();

notificationRouter.get("/", requireAuth, async (request, response, next) => {
  try {
    const input = z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
      unread: z.enum(["true", "false"]).optional()
    }).parse(request.query);
    const result = await service.listForUser(request.authUser!.id, { page: input.page, limit: input.limit, unreadOnly: input.unread === "true" });
    response.json({ success: true, message: "Notifications returned", data: result.data, meta: result.meta });
  } catch (error) { next(error); }
});

notificationRouter.get("/unread-count", requireAuth, async (request, response, next) => {
  try { response.json({ success: true, message: "Unread count returned", data: await service.unreadCount(request.authUser!.id) }); }
  catch (error) { next(error); }
});

notificationRouter.patch("/:id/read", requireAuth, async (request, response, next) => {
  try { response.json({ success: true, message: "Notification marked as read", data: await service.markRead(request.authUser!.id, String(request.params.id)) }); }
  catch (error) { next(error); }
});

notificationRouter.patch("/read-all", requireAuth, async (request, response, next) => {
  try { response.json({ success: true, message: "All notifications marked as read", data: await service.markAllRead(request.authUser!.id) }); }
  catch (error) { next(error); }
});
