import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireRole } from "../../middlewares/require-role.js";
import * as service from "./category.service.js";

const categoryInput = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  image: z.url().optional(),
  isActive: z.boolean().optional()
});
const categoryUpdate = categoryInput.partial().refine((input) => Object.keys(input).length > 0, {
  message: "At least one category field must be provided"
});

export const categoryRouter = Router();

categoryRouter.get("/", async (request, response, next) => {
  try {
    const activeOnly = request.query.activeOnly !== "false";
    response.json({ success: true, message: "Categories returned", data: await service.listCategories(activeOnly) });
  } catch (error) { next(error); }
});

categoryRouter.get("/:idOrSlug", async (request, response, next) => {
  try { response.json({ success: true, message: "Category returned", data: await service.getCategory(request.params.idOrSlug) }); }
  catch (error) { next(error); }
});

categoryRouter.post("/", requireAuth, requireRole("admin"), async (request, response, next) => {
  try { response.status(201).json({ success: true, message: "Category created", data: await service.createCategory(categoryInput.parse(request.body)) }); }
  catch (error) { next(error); }
});

categoryRouter.patch("/:id", requireAuth, requireRole("admin"), async (request, response, next) => {
  try { response.json({ success: true, message: "Category updated", data: await service.updateCategory(String(request.params.id), categoryUpdate.parse(request.body)) }); }
  catch (error) { next(error); }
});

categoryRouter.delete("/:id", requireAuth, requireRole("admin"), async (request, response, next) => {
  try { response.json({ success: true, message: "Category deleted", data: await service.deleteCategory(String(request.params.id)) }); }
  catch (error) { next(error); }
});

