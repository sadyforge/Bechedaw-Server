import { Router } from "express";
import { z } from "zod";
import * as service from "./ai.service.js";

export const aiRouter = Router();

const historyTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(2000)
}).strict();
const historyEntrySchema = z.union([
  historyTurnSchema,
  z.string().trim().min(1).max(2000).transform((content) => ({ role: "user" as const, content }))
]);

aiRouter.post("/assistant", async (request, response, next) => {
  try {
    const input = z.object({
      message: z.string().trim().min(1).max(2000),
      history: z.array(historyEntrySchema).max(8).optional().default([])
    }).parse(request.body);
    response.json({
      success: true,
      message: "Assistant response returned",
      data: await service.answerAssistant(input.message, input.history)
    });
  } catch (error) { next(error); }
});

