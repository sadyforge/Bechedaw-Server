import { env } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";

type ImgBBResponse = {
  success: boolean;
  data?: {
    url?: string;
    display_url?: string;
    delete_url?: string;
  };
  error?: { message?: string };
};

export async function uploadImageToImgBB(file: Express.Multer.File) {
  if (!env.IMGBB_API_KEY) {
    throw new ApiError(503, "Image upload is not configured. Add IMGBB_API_KEY to backend/.env");
  }

  const form = new FormData();
  form.append("image", new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);

  const response = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMGBB_API_KEY)}`, {
    method: "POST",
    body: form
  });
  const body = (await response.json()) as ImgBBResponse;

  if (!response.ok || !body.success || !body.data?.url) {
    throw new ApiError(502, body.error?.message ?? "ImgBB image upload failed");
  }

  return {
    url: body.data.url,
    displayUrl: body.data.display_url ?? body.data.url,
    deleteUrl: body.data.delete_url ?? null
  };
}
