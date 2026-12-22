import { isValidObjectId } from "mongoose";
import { CategoryModel } from "./category.model.js";
import { ApiError } from "../../utils/api-error.js";
import { ListingModel } from "../listings/listing.model.js";

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

async function ensureUniqueCategoryName(name: string, excludeId?: string) {
  const duplicate = await CategoryModel.findOne({
    name,
    ...(excludeId ? { _id: { $ne: excludeId } } : {})
  })
    .collation({ locale: "en", strength: 2 })
    .select("_id")
    .lean();

  if (duplicate) throw new ApiError(409, "A category with this name already exists");
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export async function listCategories(activeOnly = true) {
  const filter = activeOnly ? { isActive: true } : {};
  return CategoryModel.find(filter).sort({ name: 1 }).lean();
}

export async function getCategory(idOrSlug: string) {
  const category = await CategoryModel.findOne({
    $or: [{ slug: idOrSlug }, ...(isValidObjectId(idOrSlug) ? [{ _id: idOrSlug }] : [])]
  }).lean();
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

export async function createCategory(input: { name: string; description?: string; image?: string; isActive?: boolean }) {
  await ensureUniqueCategoryName(input.name);
  try {
    return await CategoryModel.create({ ...input, slug: slugify(input.name) });
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new ApiError(409, "A category with this name already exists");
    throw error;
  }
}

export async function updateCategory(id: string, input: { name?: string; description?: string; image?: string; isActive?: boolean }) {
  if (input.name) await ensureUniqueCategoryName(input.name, id);
  const update = { ...input, ...(input.name ? { slug: slugify(input.name) } : {}) };
  try {
    const category = await CategoryModel.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
    if (!category) throw new ApiError(404, "Category not found");
    return category;
  } catch (error) {
    if (isDuplicateKeyError(error)) throw new ApiError(409, "A category with this name already exists");
    throw error;
  }
}

export async function deleteCategory(id: string) {
  const listingCount = await ListingModel.countDocuments({ categoryId: id });
  if (listingCount > 0) throw new ApiError(409, "Category cannot be deleted while listings are attached");
  const category = await CategoryModel.findByIdAndDelete(id).lean();
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

