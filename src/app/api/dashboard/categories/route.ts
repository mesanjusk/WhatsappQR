import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { assertLimit, requireTenant } from "@/lib/auth/guards";
import { categorySchema } from "@/lib/validators";
import { nextSortOrder } from "@/lib/tenant-helpers";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  const t = await requireTenant();
  const { categories, subcategories, menuItems } = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [cats, subCounts, itemCounts] = await Promise.all([
    categories.find(f).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    subcategories.aggregate<{ _id: ObjectId; n: number }>([{ $match: f }, { $group: { _id: "$categoryId", n: { $sum: 1 } } }]).toArray(),
    menuItems.aggregate<{ _id: ObjectId; n: number }>([{ $match: f }, { $group: { _id: "$categoryId", n: { $sum: 1 } } }]).toArray(),
  ]);
  return {
    items: cats.map((c) => ({
      ...c,
      subcategoryCount: subCounts.find((s) => s._id.equals(c._id))?.n ?? 0,
      itemCount: itemCounts.find((s) => s._id.equals(c._id))?.n ?? 0,
    })),
  };
});

export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "categories.edit", write: true });
  const data = await body(req, categorySchema);
  await assertLimit(t, "categories");
  const { categories } = await cols();
  const now = new Date();
  const doc = {
    _id: new ObjectId(), restaurantId: t.restaurantId, ...data, sortOrder: await nextSortOrder(categories, { restaurantId: t.restaurantId, deletedAt: null }),
    createdAt: now, updatedAt: now, deletedAt: null,
  };
  await categories.insertOne(doc);
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "category.create", { restaurantId: t.restaurantId, entityId: doc._id, meta: { name: data.name } });
  return { id: doc._id, item: doc };
});
