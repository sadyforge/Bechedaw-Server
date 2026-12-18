import "dotenv/config";
import { auth } from "../src/config/auth.js";
import { connectDatabase, disconnectDatabase, mongoDatabase } from "../src/config/database.js";
import { env } from "../src/config/env.js";

if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
  throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be configured in backend/.env");
}

await connectDatabase();
const existing = await mongoDatabase.collection<{ _id: string; role?: string }>("users").findOne({ email: env.ADMIN_EMAIL });

if (!existing) {
  const result = await auth.api.signUpEmail({
    body: { name: env.ADMIN_NAME, email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD }
  });
  await mongoDatabase.collection("users").updateOne({ email: env.ADMIN_EMAIL }, { $set: { role: "admin", sellerStatus: "none", isBanned: false } });
  console.log(`Admin account created: ${env.ADMIN_EMAIL}`);
} else {
  await mongoDatabase.collection("users").updateOne({ _id: existing._id }, { $set: { role: "admin", sellerStatus: "none", isBanned: false } });
  console.log(`Existing account promoted to admin: ${env.ADMIN_EMAIL}`);
}

await disconnectDatabase();
