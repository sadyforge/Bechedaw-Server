import { Router } from "express";
import { z } from "zod";
import { auth } from "../../config/auth.js";
import { mongoDatabase } from "../../config/database.js";
import { SellerApplicationModel } from "../seller-applications/seller-application.model.js";
const registerSchema = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.email(),
    password: z.string().min(6).regex(/[A-Z]/, "Password must contain an uppercase letter").regex(/[a-z]/, "Password must contain a lowercase letter"),
    image: z.url().optional(),
    // Public registration is limited to buyer ("buy") and pending seller ("sell").
    // Admin accounts are provisioned only by the trusted seed script.
    registrationIntent: z.enum(["buy", "sell"]),
    businessName: z.string().trim().min(2).max(120).optional(),
    businessDescription: z.string().trim().min(10).max(1000).optional()
});
export const authRouter = Router();
authRouter.post("/register", async (request, response, next) => {
    try {
        const input = registerSchema.parse(request.body);
        if (input.registrationIntent === "sell" && (!input.businessName || !input.businessDescription)) {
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
        const users = mongoDatabase.collection("users");
        const role = input.registrationIntent === "sell" ? "seller" : "user";
        const sellerStatus = input.registrationIntent === "sell" ? "pending" : "none";
        await users.updateOne({ email: input.email }, {
            $set: {
                role,
                sellerStatus,
                ...(input.registrationIntent === "sell"
                    ? { businessName: input.businessName, businessDescription: input.businessDescription }
                    : {})
            }
        });
        if (input.registrationIntent === "sell") {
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
            message: input.registrationIntent === "sell" ? "Seller application submitted" : "Account created",
            data: {
                user: { id: result.user.id, name: result.user.name, email: result.user.email, image: result.user.image ?? null },
                role,
                sellerStatus,
                token: result.token ?? null
            }
        });
    }
    catch (error) {
        next(error);
    }
});
