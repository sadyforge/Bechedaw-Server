import "dotenv/config";
import { z } from "zod";
const envSchema = z.object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    FRONTEND_ORIGIN: z.string().url().default("http://localhost:3000"),
    MONGODB_URI: z.string().optional(),
    MONGODB_DB_NAME: z.string().default("bechedaw"),
    MONGODB_DNS_SERVERS: z.string().default("8.8.8.8,1.1.1.1"),
    BETTER_AUTH_SECRET: z.string().optional(),
    BETTER_AUTH_URL: z.string().url().default("http://localhost:5000"),
    BETTER_AUTH_TRUSTED_ORIGINS: z.string().default("http://localhost:3000"),
    BETTER_AUTH_JWT_ISSUER: z.string().url().default("http://localhost:5000"),
    BETTER_AUTH_JWT_AUDIENCE: z.string().url().default("http://localhost:5000"),
    BETTER_AUTH_JWKS_URL: z.string().url().optional(),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_CURRENCY: z.string().length(3).default("bdt"),
    IMGBB_API_KEY: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().optional(),
    ADMIN_NAME: z.string().default("Bechedaw Admin"),
    ADMIN_EMAIL: z.email().optional(),
    ADMIN_PASSWORD: z.string().min(8).optional()
});
export const env = envSchema.parse(process.env);
