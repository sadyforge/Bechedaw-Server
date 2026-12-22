import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import mongoose from "mongoose";
import { ApiError } from "../utils/api-error.js";

export const globalErrorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      success: false,
      message: "Validation failed",
      errorSources: error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }))
    });
    return;
  }

  if (error instanceof ApiError) {
    response.status(error.statusCode).json({ success: false, message: error.message, errorSources: error.errorSources });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    response.status(404).json({ success: false, message: "Resource not found" });
    return;
  }

  const authError = error as { statusCode?: number; body?: { message?: string }; message?: string };
  if (authError.statusCode && authError.statusCode < 500) {
    response.status(authError.statusCode).json({
      success: false,
      message: authError.body?.message ?? authError.message ?? "Authentication request failed"
    });
    return;
  }

  console.error(error);
  response.status(500).json({ success: false, message: "Internal server error" });
};

