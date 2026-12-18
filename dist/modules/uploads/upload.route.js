import { Router } from "express";
import multer from "multer";
import { ApiError } from "../../utils/api-error.js";
import { uploadImageToImgBB } from "./upload.service.js";
const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
        if (!allowedTypes.has(file.mimetype)) {
            callback(new ApiError(400, "Only JPG, PNG, WEBP, and GIF images are allowed"));
            return;
        }
        callback(null, true);
    }
});
export const uploadRouter = Router();
// Intentionally public: registration requires a profile image before a session exists.
// Type and size are validated above; listing images are still guarded by seller-only routes.
uploadRouter.post("/image", upload.single("file"), async (request, response, next) => {
    try {
        if (!request.file) {
            throw new ApiError(400, "An image file is required");
        }
        const image = await uploadImageToImgBB(request.file);
        response.status(201).json({ success: true, message: "Image uploaded", data: image });
    }
    catch (error) {
        next(error);
    }
});
