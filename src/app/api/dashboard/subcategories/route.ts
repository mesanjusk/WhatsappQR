import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { subcategorySchema } from "@/lib/validators";
import { findOwned, nextSortOrder } from "@/lib/tenant-helpers";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  const t = await requireTenant();
  const { subcategories, menuItems } = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [subs, counts] = await Promise.all([
    subcategories.find(f).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    menuItems.aggregate<{ _id: ObjectId; n: number }>([{ $match: { ...f, subcategoryId: { $ne: null } } }, { $group: { _id: "$subcategoryId", n: { $sum: 1 } } }]).toArray(),
  ]);
  return { items: subs.map((s) => ({ ...s, itemCount: counts.find((c) => c._id.equals(s._id))?.n ?? 0 })) };
});

export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "categories.edit", write: true });
  const data = await body(req, subcategorySchema);
  const { categories, subcategories } = await cols();
  const cat = await findOwned(categories, data.categoryId, t.restaurantId, "Category");
  const now = new Date();
  const doc = {
    _id: new ObjectId(), restaurantId: t.restaurantId, ...data, categoryId: cat._id,
    sortOrder: await nextSortOrder(subcategories, { restaurantId: t.restaurantId, categoryId: cat._id, deletedAt: null }),
    createdAt: now, updatedAt: now, deletedAt: null,
  };
  await subcategories.insertOne(doc);
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "subcategory.create", { restaurantId: t.restaurantId, entityId: doc._id, meta: { name: data.name } });
  return { id: doc._id, item: doc };
});
