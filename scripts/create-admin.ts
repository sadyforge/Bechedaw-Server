import "dotenv/config";
import { auth } from "../src/config/auth.js";
import { connectDatabase, disconnectDatabase, mongoDatabase } from "../src/config/database.js";

const email = process.argv[2] ?? "admin2@bechedaw.com";
const password = process.argv[3] ?? "Admin@Bechedaw1";

async function main() {
  await connectDatabase();
  const existing = await mongoDatabase.collection("users").findOne({ email });
  if (existing) {
    console.log("user exists already:", existing.role);
  } else {
    await auth.api.signUpEmail({ body: { name: "Bechedaw Admin", email, password } });
    console.log("signed up");
  }
  await mongoDatabase.collection("users").updateOne({ email }, { $set: { role: "admin", sellerStatus: "none", isBanned: false } });
  const check = await mongoDatabase.collection("users").findOne({ email }, { projection: { role: 1, sellerStatus: 1, isBanned: 1 } });
  console.log("final:", JSON.stringify(check));
  await disconnectDatabase();
}

main().catch((error) => { console.error(error); process.exit(1); });
