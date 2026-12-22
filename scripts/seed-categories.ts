import "dotenv/config";
import { ObjectId } from "mongodb";
import { connectDatabase, disconnectDatabase, mongoDatabase } from "../src/config/database.js";

type SeedCategory = {
  id: string;
  name: string;
  slug: string;
  description: string;
};

/** Same IDs as frontend/components/listing-form.tsx fallback options. */
const categories: SeedCategory[] = [
  { id: "65f1a0c2b9d44e7a8c001020", name: "Electronics", slug: "electronics", description: "Phones, computers, cameras and related devices." },
  { id: "65f1a0c2b9d44e7a8c001021", name: "Furniture", slug: "furniture", description: "Chairs, tables, beds and other home furniture." },
  { id: "65f1a0c2b9d44e7a8c001022", name: "Vehicles", slug: "vehicles", description: "Cars, motorcycles, bicycles and vehicle parts." },
  { id: "65f1a0c2b9d44e7a8c001023", name: "Books", slug: "books", description: "Books, magazines, comics and study materials." },
  { id: "65f1a0c2b9d44e7a8c001024", name: "Fashion", slug: "fashion", description: "Clothing, shoes, bags and accessories." },
  { id: "65f1a0c2b9d44e7a8c001025", name: "Home Appliances", slug: "home-appliances", description: "Kitchen and household appliances." }
];

await connectDatabase();
const collection = mongoDatabase.collection("categories");

for (const category of categories) {
  const result = await collection.updateOne(
    { $or: [{ _id: new ObjectId(category.id) }, { slug: category.slug }, { name: category.name }] },
    {
      $setOnInsert: {
        _id: new ObjectId(category.id),
        name: category.name,
        slug: category.slug,
        description: category.description,
        image: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    },
    { upsert: true }
  );
  console.log(result.upsertedCount ? `Created category: ${category.name}` : `Already present: ${category.name}`);
}

await disconnectDatabase();
