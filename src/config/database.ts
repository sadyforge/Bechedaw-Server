import dns from "node:dns";
import { MongoClient } from "mongodb";
import mongoose from "mongoose";
import { env } from "./env.js";

const connectionOptions = { serverSelectionTimeoutMS: 5000 };

dns.setServers(env.MONGODB_DNS_SERVERS.split(",").map((server) => server.trim()).filter(Boolean));

export const mongoClient = new MongoClient(env.MONGODB_URI ?? "mongodb://127.0.0.1:27017", connectionOptions);
export const mongoDatabase = mongoClient.db(env.MONGODB_DB_NAME);

let connectionPromise: Promise<void> | null = null;

export function connectDatabase(): Promise<void> {
  if (!env.MONGODB_URI) {
    console.warn("MONGODB_URI is not configured; database connection is deferred.");
    return Promise.resolve();
  }

  connectionPromise ??= (async () => {
    await mongoClient.connect();
    await mongoose.connect(env.MONGODB_URI as string, { dbName: env.MONGODB_DB_NAME, ...connectionOptions });
    // The users collection is managed by Better Auth (not Mongoose), so its
    // marketplace lookup index is ensured here instead of in a schema.
    await mongoDatabase.collection("users").createIndex({ role: 1, sellerStatus: 1 });
  })().catch((error) => {
    connectionPromise = null;
    throw error;
  });

  return connectionPromise;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  await mongoClient.close();
}

