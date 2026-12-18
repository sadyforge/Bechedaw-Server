import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";
import { env } from "./env.js";
import { mongoClient, mongoDatabase } from "./database.js";
const authSecret = env.BETTER_AUTH_SECRET ?? "development-only-secret-change-before-deploy";
export const auth = betterAuth({
    database: mongodbAdapter(mongoDatabase, { client: mongoClient }),
    baseURL: env.BETTER_AUTH_URL,
    secret: authSecret,
    emailAndPassword: {
        enabled: true
    },
    trustedOrigins: env.BETTER_AUTH_TRUSTED_ORIGINS.split(",").map((origin) => origin.trim()),
    user: {
        modelName: "users",
        additionalFields: {
            role: { type: "string", required: true, defaultValue: "user", input: false },
            sellerStatus: { type: "string", required: true, defaultValue: "none", input: false },
            phone: { type: "string", required: false, input: true },
            address: { type: "json", required: false, input: true },
            businessName: { type: "string", required: false, input: false },
            businessDescription: { type: "string", required: false, input: false },
            isBanned: { type: "boolean", required: true, defaultValue: false, input: false },
            wishlist: { type: "string[]", required: true, defaultValue: [], input: false }
        }
    },
    plugins: [
        jwt({
            jwt: {
                issuer: env.BETTER_AUTH_JWT_ISSUER,
                audience: env.BETTER_AUTH_JWT_AUDIENCE,
                expirationTime: "15m",
                definePayload: ({ user }) => ({ sub: user.id })
            }
        })
    ]
});
