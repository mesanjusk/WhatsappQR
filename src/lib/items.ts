import "server-only";
import type { ObjectId } from "mongodb";
import { cols, oid } from "./db";
import { badRequest } from "./errors";

/** Ensures category (and optional subcategory) belong to this tenant and to each other. */
export async function resolvePlacement(restaurantId: ObjectId, categoryId: string, subcategoryId: string | null | undefined) {
  const { categories, subcategories } = await cols();
  const cid = oid(categoryId);
  const cat = cid ? await categories.findOne({ _id: cid, restaurantId, deletedAt: null }) : null;
  if (!cat) throw badRequest("Selected category was not found");
  let sub = null;
  if (subcategoryId) {
    const sid = oid(subcategoryId);
    sub = sid ? await subcategories.findOne({ _id: sid, restaurantId, deletedAt: null }) : null;
    if (!sub) throw badRequest("Selected subcategory was not found");
    if (!sub.categoryId.equals(cat._id)) throw badRequest("The subcategory does not belong to the selected category");
  }
  return { categoryId: cat._id, subcategoryId: sub?._id ?? null };
}
