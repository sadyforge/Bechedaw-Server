import { model, Schema } from "mongoose";

const categorySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80, unique: true },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    description: { type: String, trim: true, maxlength: 500, default: null },
    image: { type: String, default: null },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true, strict: true, collection: "categories" }
);

categorySchema.index({ isActive: 1, name: 1 });

export const CategoryModel = model("Category", categorySchema);

