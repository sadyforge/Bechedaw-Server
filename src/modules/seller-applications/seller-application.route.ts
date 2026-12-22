import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { mongoDatabase } from "../../config/database.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireRole } from "../../middlewares/require-role.js";
import { SellerApplicationModel } from "./seller-application.model.js";

const upgradeSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  businessDescription: z.string().trim().min(10).max(1000),
  documentUrl: z.url()
});

export const sellerApplicationRouter = Router();

// Existing buyers apply to sell. The document is uploaded through the shared
// image endpoint first; only its stored URL is accepted from the client.
sellerApplicationRouter.post("/", requireAuth, requireRole("user"), async (request, response, next) => {
  try {
    const input = upgradeSchema.parse(request.body);
    const pending = await SellerApplicationModel.findOne({ userId: request.authUser!.id, status: "pending" }).lean();
    if (pending) {
      response.status(409).json({ success: false, message: "You already have a pending seller application" });
      return;
    }

    const application = await SellerApplicationModel.create({
      userId: request.authUser!.id,
      applicationType: "upgrade",
      businessName: input.businessName,
      businessDescription: input.businessDescription,
      documentRef: {
        provider: "imgbb",
        assetId: input.documentUrl,
        storagePath: input.documentUrl,
        resourceType: "image",
        originalName: "nid-document",
        mimeType: "image/*",
        sizeBytes: 1
      },
      status: "pending"
    });

    const userIds: Array<string | ObjectId> = [request.authUser!.id];
    if (ObjectId.isValid(request.authUser!.id)) userIds.push(new ObjectId(request.authUser!.id));
    const userUpdate = await mongoDatabase.collection("users").updateOne(
      { _id: { $in: userIds }, role: "user", sellerStatus: { $ne: "approved" } } as never,
      { $set: { sellerStatus: "pending" } }
    );
    if (userUpdate.matchedCount !== 1) {
      await SellerApplicationModel.deleteOne({ _id: application._id, status: "pending" });
      response.status(409).json({ success: false, message: "Your account changed before the application could be submitted" });
      return;
    }

    response.status(201).json({ success: true, message: "Seller application submitted", data: application });
  } catch (error) { next(error); }
});

sellerApplicationRouter.get("/mine", requireAuth, async (request, response, next) => {
  try {
    const application = await SellerApplicationModel.findOne({ userId: request.authUser!.id }).sort({ createdAt: -1 }).lean();
    response.json({ success: true, message: "Seller application returned", data: application ?? null });
  } catch (error) { next(error); }
});
