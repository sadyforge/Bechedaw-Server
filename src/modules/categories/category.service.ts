import { CategoryModel } from "./category.model.js";
import { ApiError } from "../../utils/api-error.js";
import { ListingModel } from "../listings/listing.model.js";

function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function listCategories(activeOnly = true) {
  const filter = activeOnly ? { isActive: true } : {};
  return CategoryModel.find(filter).sort({ name: 1 }).lean();
}

export async function getCategory(idOrSlug: string) {
  const category = await CategoryModel.findOne({ $or: [{ slug: idOrSlug }, { _id: idOrSlug }] }).lean();
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

export async function createCategory(input: { name: string; description?: string; image?: string; isActive?: boolean }) {
  return CategoryModel.create({ ...input, slug: slugify(input.name) });
}

export async function updateCategory(id: string, input: { name?: string; description?: string; image?: string; isActive?: boolean }) {
  const update = { ...input, ...(input.name ? { slug: slugify(input.name) } : {}) };
  const category = await CategoryModel.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

export async function deleteCategory(id: string) {
  const listingCount = await ListingModel.countDocuments({ categoryId: id });
  if (listingCount > 0) throw new ApiError(409, "Category cannot be deleted while listings are attached");
  const category = await CategoryModel.findByIdAndDelete(id).lean();
  if (!category) throw new ApiError(404, "Category not found");
  return category;
}

