import dns from "node:dns";
import { MongoClient } from "mongodb";
import mongoose from "mongoose";
import { env } from "./env.js";

const connectionOptions = { serverSelectionTimeoutMS: 5000 };

dns.setServers(env.MONGODB_DNS_SERVERS.split(",").map((server) => server.trim()).filter(Boolean));

export const mongoClient = new MongoClient(env.MONGODB_URI ?? "mongodb://127.0.0.1:27017", connectionOptions);
export const mongoDatabase = mongoClient.db(env.MONGODB_DB_NAME);

export async function connectDatabase(): Promise<void> {
  if (!env.MONGODB_URI) {
    console.warn("MONGODB_URI is not configured; database connection is deferred.");
    return;
  }

  await mongoClient.connect();
  await mongoose.connect(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME, ...connectionOptions });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  await mongoClient.close();
}

