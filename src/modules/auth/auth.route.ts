import { Router } from "express";
import { auth } from "../../config/auth.js";
import { mongoDatabase } from "../../config/database.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { SellerApplicationModel } from "../seller-applications/seller-application.model.js";
import { registrationSchema, resolveRegistrationAccess } from "./registration-policy.js";

export const authRouter = Router();

authRouter.get("/access", requireAuth, (_request, response) => {
  response.json({ success: true, message: "Account access confirmed", data: { allowed: true } });
});

authRouter.post("/register", async (request, response, next) => {
  try {
    const input = registrationSchema.parse(request.body);
    const isSellerRegistration = input.registrationIntent === "sell";
    if (isSellerRegistration && (!input.businessName || !input.businessDescription)) {
      response.status(400).json({ success: false, message: "Business name and description are required for seller registration" });
      return;
    }

    const result = await auth.api.signUpEmail({
      body: {
        name: input.name,
        email: input.email,
        password: input.password,
        image: input.image
      }
    });

    const userId = result.user.id;
    const users = mongoDatabase.collection<{ _id: string }>("users");
    // Better Auth creates the account with safe defaults; the trusted server-side
    // registration policy assigns the marketplace role/status before responding.
    const { role, sellerStatus } = resolveRegistrationAccess(input.registrationIntent);

    await users.updateOne(
      { email: result.user.email },
      {
        $set: {
          role,
          sellerStatus,
          ...(isSellerRegistration
            ? { businessName: input.businessName, businessDescription: input.businessDescription }
            : {})
        }
      }
    );

    if (isSellerRegistration) {
      await SellerApplicationModel.create({
        userId,
        applicationType: "sell_registration",
        businessName: input.businessName,
        businessDescription: input.businessDescription,
        status: "pending"
      });
    }

    response.status(201).json({
      success: true,
      message: isSellerRegistration ? "Seller application submitted" : "Account created",
      data: {
        user: { id: result.user.id, name: result.user.name, email: result.user.email, image: result.user.image ?? null },
        role,
        sellerStatus,
        token: result.token ?? null
      }
    });
  } catch (error) {
    next(error);
  }
});

