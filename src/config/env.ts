import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";
import { envSchema } from "./env-schema.js";

loadEnv({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

export const env = envSchema.parse(process.env);

