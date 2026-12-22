import { Types } from "mongoose";
import { CategoryModel } from "../src/modules/categories/category.model.js";
import { ListingModel } from "../src/modules/listings/listing.model.js";
import { env } from "../src/config/env.js";

type CategoryGroup = "electronics" | "fashion" | "home" | "vehicles" | "books" | "appliances";
type Condition = "new" | "like-new" | "used" | "refurbished";

type DemoListingSeed = {
  id: string;
  categoryGroup: CategoryGroup;
  title: string;
  description: string;
  priceMinor: number;
  condition: Condition;
  location: string;
  imageUrl: string;
};

const developmentMarker = /(^|[.-])(?:dev|development|test|sandbox|staging)(?:[.-]|$)/i;
const productionMarker = /(^|[.-])(?:prod|production|live)(?:[.-]|$)/i;
const allowConfirmedRemoteDev = process.argv.includes("--allow-confirmed-remote-dev");
const preflightOnly = process.argv.includes("--preflight");

const categoryAliases: Record<CategoryGroup, string[]> = {
  electronics: ["electronics"],
  fashion: ["fashion", "clothing"],
  home: ["home & living", "home and living", "furniture"],
  vehicles: ["vehicles", "vehicle", "automotive"],
  books: ["books", "books & media"],
  appliances: ["home appliances", "appliances", "home & living", "home and living"]
};

const seeds: DemoListingSeed[] = [
  {
    id: "68f1a0c2b9d44e7a8c001201",
    categoryGroup: "electronics",
    title: "Samsung Galaxy A54 5G 128GB",
    description: "Demo sample listing for browsing only, not an actual sale offer. Galaxy A54 5G with 8GB RAM and 128GB storage; clean screen, working cameras and battery, with charging cable included.",
    priceMinor: 1850000,
    condition: "like-new",
    location: "Dhanmondi, Dhaka",
    imageUrl: "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001202",
    categoryGroup: "electronics",
    title: "Lenovo ThinkPad T480 Core i5",
    description: "Demo sample listing for browsing only, not an actual sale offer. ThinkPad T480 with Core i5, 16GB RAM and 512GB SSD; keyboard, ports and webcam tested, charger included.",
    priceMinor: 3200000,
    condition: "used",
    location: "Agrabad, Chattogram",
    imageUrl: "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001203",
    categoryGroup: "electronics",
    title: "Sony WH-1000XM4 Wireless Headphones",
    description: "Demo sample listing for browsing only, not an actual sale offer. Over-ear noise-cancelling headphones with Bluetooth, carry case and charging lead; cushions are clean and controls work.",
    priceMinor: 1250000,
    condition: "like-new",
    location: "Uttara, Dhaka",
    imageUrl: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001204",
    categoryGroup: "electronics",
    title: "Fujifilm X-T30 II Mirrorless Camera",
    description: "Demo sample listing for browsing only, not an actual sale offer. X-T30 II camera body with one battery, charger and strap; sensor and dials are in good working order.",
    priceMinor: 7500000,
    condition: "used",
    location: "Zindabazar, Sylhet",
    imageUrl: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001205",
    categoryGroup: "fashion",
    title: "Embroidered Cotton Kurti, Size M",
    description: "Demo sample listing for browsing only, not an actual sale offer. Lightweight cotton kurti with embroidered neckline, size M; unworn, with measurements available for the sample listing.",
    priceMinor: 120000,
    condition: "new",
    location: "New Market, Dhaka",
    imageUrl: "https://images.unsplash.com/photo-1595777457583-95e059d581b8?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001206",
    categoryGroup: "fashion",
    title: "Red Running Sneakers, UK Size 9",
    description: "Demo sample listing for browsing only, not an actual sale offer. Lightweight running sneakers in UK size 9 with cushioned soles; worn a few times and cleaned before listing.",
    priceMinor: 280000,
    condition: "like-new",
    location: "GEC Circle, Chattogram",
    imageUrl: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001207",
    categoryGroup: "home",
    title: "Solid Wood Reading Chair",
    description: "Demo sample listing for browsing only, not an actual sale offer. Compact solid-wood reading chair with a neutral cushion; sturdy frame, minor surface marks and suitable for a small flat.",
    priceMinor: 650000,
    condition: "used",
    location: "Mirpur 10, Dhaka",
    imageUrl: "https://images.unsplash.com/photo-1503602642458-232111445657?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001208",
    categoryGroup: "home",
    title: "Round Wooden Coffee Table",
    description: "Demo sample listing for browsing only, not an actual sale offer. Round wooden coffee table in good condition with a stable base; a few light marks on the top and easy to carry.",
    priceMinor: 800000,
    condition: "used",
    location: "Amberkhana, Sylhet",
    imageUrl: "https://images.unsplash.com/photo-1493663284031-b7e3aefcae8e?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001209",
    categoryGroup: "vehicles",
    title: "Hybrid City Bicycle, 21-Speed",
    description: "Demo sample listing for browsing only, not an actual sale offer. 21-speed hybrid bicycle with working gears and brakes, front light and rear carrier; ready for a local test ride.",
    priceMinor: 1450000,
    condition: "used",
    location: "Bashundhara, Dhaka",
    imageUrl: "https://images.unsplash.com/photo-1485965120184-e220f721d03e?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001210",
    categoryGroup: "vehicles",
    title: "125cc Commuter Motorcycle",
    description: "Demo sample listing for browsing only, not an actual sale offer. Sample 125cc commuter motorcycle entry with current registration noted, routine servicing recorded and inspection invited.",
    priceMinor: 13500000,
    condition: "used",
    location: "Shaheb Bazar, Rajshahi",
    imageUrl: "https://images.unsplash.com/photo-1558981806-ec527fa84c39?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001211",
    categoryGroup: "books",
    title: "HSC Physics and Chemistry Textbook Set",
    description: "Demo sample listing for browsing only, not an actual sale offer. Two HSC study books with intact pages and light cover wear; useful as a sample listing for student materials.",
    priceMinor: 110000,
    condition: "used",
    location: "Sonadanga, Khulna",
    imageUrl: "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&w=1200&q=85"
  },
  {
    id: "68f1a0c2b9d44e7a8c001212",
    categoryGroup: "appliances",
    title: "1.8L Electric Rice Cooker",
    description: "Demo sample listing for browsing only, not an actual sale offer. 1.8L electric rice cooker with inner pot and measuring cup; heating and keep-warm functions are shown as tested.",
    priceMinor: 220000,
    condition: "like-new",
    location: "Halishahar, Chattogram",
    imageUrl: "https://images.unsplash.com/photo-1570222094114-d054a817e56b?auto=format&fit=crop&w=1200&q=85"
  }
];

function assertDevelopmentTarget(): void {
  if (process.env.NODE_ENV !== "development" || !env.MONGODB_URI) {
    throw new Error("Refusing to seed: NODE_ENV must be explicitly development and MONGODB_URI must be configured.");
  }

  let host: string;
  let uriDatabase = "";
  try {
    const uri = new URL(env.MONGODB_URI);
    host = uri.hostname.toLowerCase();
    uriDatabase = decodeURIComponent(uri.pathname.replace(/^\//, ""));
  } catch {
    throw new Error("Refusing to seed: the configured MongoDB target could not be verified.");
  }

  const configuredDatabase = env.MONGODB_DB_NAME.toLowerCase();
  if ([host, configuredDatabase, uriDatabase].some((value) => productionMarker.test(value))) {
    throw new Error("Refusing to seed: the configured MongoDB target contains a production/live marker.");
  }

  const localHost = ["localhost", "127.0.0.1", "::1"].includes(host);
  const explicitRemoteDevelopmentTarget =
    developmentMarker.test(host) &&
    developmentMarker.test(configuredDatabase) &&
    (!uriDatabase || developmentMarker.test(uriDatabase));

  if (!localHost && !explicitRemoteDevelopmentTarget && !allowConfirmedRemoteDev) {
    throw new Error("Refusing to seed: this is not a clearly identified development database. Use a local MongoDB target or a remote host and database explicitly marked dev/test/sandbox/staging.");
  }
}

async function verifyImageUrls(): Promise<void> {
  const uniqueUrls = [...new Set(seeds.map((seed) => seed.imageUrl))];
  const results = await Promise.all(uniqueUrls.map(async (url) => {
    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "images.unsplash.com") {
      throw new Error("Refusing to seed: a demo image URL is not an approved HTTPS image host.");
    }

    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(15000) });
    if (!response.ok || !response.headers.get("content-type")?.toLowerCase().startsWith("image/")) {
      throw new Error(`Refusing to seed: a demo image URL failed verification (HTTP ${response.status}).`);
    }
    return url;
  }));
  console.log(`Verified ${results.length} demo image URLs.`);
}

function resolveCategories(activeCategories: Array<{ _id: Types.ObjectId; name: string }>): Map<CategoryGroup, Types.ObjectId> {
  const resolved = new Map<CategoryGroup, Types.ObjectId>();
  const groups = [...new Set(seeds.map((seed) => seed.categoryGroup))];

  for (const group of groups) {
    const aliases = categoryAliases[group].map((name) => name.toLowerCase());
    const category = activeCategories.find((candidate) => aliases.includes(candidate.name.trim().toLowerCase()));
    if (!category) {
      throw new Error(`Refusing to seed: no active existing category matches the required "${group}" group.`);
    }
    resolved.set(group, category._id);
  }

  if (new Set([...resolved.values()].map((categoryId) => categoryId.toString())).size < 4) {
    throw new Error("Refusing to seed: at least four distinct existing active categories are required.");
  }
  return resolved;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function main(): Promise<void> {
  assertDevelopmentTarget();
  await verifyImageUrls();

  const { connectDatabase, disconnectDatabase, mongoDatabase } = await import("../src/config/database.js");
  await connectDatabase();

  try {
    const approvedSeller = await mongoDatabase.collection("users").findOne(
      {
        role: "seller",
        sellerStatus: "approved",
        isBanned: { $ne: true },
        $or: [
          { suspensionUntil: null },
          { suspensionUntil: { $exists: false } },
          { suspensionUntil: { $lte: new Date() } }
        ]
      },
      { projection: { _id: 1 }, sort: { _id: 1 } }
    );
    if (!approvedSeller) {
      throw new Error("Refusing to seed: no existing approved, unrestricted seller was found.");
    }

    const activeCategories = await CategoryModel.find({ isActive: true }).select("_id name").lean();
    const categories = resolveCategories(activeCategories);
    const sellerId = String(approvedSeller._id);
    const now = new Date();
    const listingCollection = mongoDatabase.collection("listings");
    let inserted = 0;
    let skipped = 0;

    const preparedListings = seeds.map((seed) => {
      const categoryId = categories.get(seed.categoryGroup);
      if (!categoryId) throw new Error(`Missing active category for group "${seed.categoryGroup}".`);
      const listing = {
        _id: new Types.ObjectId(seed.id),
        sellerId,
        categoryId,
        title: seed.title,
        description: seed.description,
        images: [seed.imageUrl],
        priceMinor: seed.priceMinor,
        currency: "BDT",
        condition: seed.condition,
        location: seed.location,
        status: "active",
        rejectionReason: null,
        isFeatured: false,
        views: 0,
        reservation: null,
        publishedAt: now,
        removedAt: null,
        createdAt: now,
        updatedAt: now
      };
      return { seed, listing };
    });

    for (const { listing } of preparedListings) {
      await new ListingModel(listing).validate();
    }

    const distinctCategoryCount = new Set([...categories.values()].map((categoryId) => categoryId.toString())).size;
    console.log(`Preflight passed: eligible seller found; ${categories.size} category groups mapped across ${distinctCategoryCount} active categories; ${preparedListings.length} listings match the existing schema.`);
    if (preflightOnly) {
      console.log("Preflight only: no listing records were written.");
      return;
    }

    for (const { listing } of preparedListings) {
      const existingTitle = await listingCollection.findOne(
        { title: { $regex: `^${escapeRegex(listing.title)}$`, $options: "i" } },
        { projection: { _id: 1 } }
      );
      if (existingTitle) {
        skipped += 1;
        continue;
      }

      const result = await listingCollection.updateOne(
        { _id: listing._id },
        { $setOnInsert: listing },
        { upsert: true }
      );
      if (result.upsertedCount === 1) inserted += 1;
      else skipped += 1;
    }

    const seedIds = new Set(preparedListings.map(({ listing }) => listing._id.toString()));
    const browsePage = await listingCollection
      .find({ status: "active", removedAt: null }, { projection: { _id: 1 } })
      .sort({ createdAt: -1 })
      .limit(12)
      .toArray();
    const browseVisibleCount = browsePage.filter((listing) => seedIds.has(listing._id.toString())).length;
    if (browseVisibleCount !== seeds.length) {
      throw new Error(`Only ${browseVisibleCount} of ${seeds.length} seeded listings appear in Browse's first 12 results.`);
    }

    console.log(`Demo listing seed complete: ${inserted} inserted, ${skipped} skipped.`);
    console.log(`Verified ${browseVisibleCount} seeded listings are visible in Browse's first page.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Demo listing seed failed.";
  const redacted = env.MONGODB_URI
    ? message.replaceAll(env.MONGODB_URI, "[redacted MongoDB URI]").replace(/mongodb(?:\+srv)?:\/\/[^@\s]+@/gi, "mongodb://[redacted]@")
    : message;
  console.error(redacted);
  process.exitCode = 1;
});
