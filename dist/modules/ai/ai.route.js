import { Router } from "express";
import { z } from "zod";
import * as service from "./ai.service.js";
export const aiRouter = Router();
aiRouter.post("/assistant", async (request, response, next) => {
    try {
        const message = z.object({ message: z.string().trim().min(1).max(2000) }).parse(request.body).message;
        response.json({ success: true, message: "Assistant response returned", data: await service.answerAssistant(message) });
    }
    catch (error) {
        next(error);
    }
});
