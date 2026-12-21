import { z } from "zod";
import { patchBody, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { subcategorySchema } from "@/lib/validators";
import { findOwned } from "@/lib/tenant-helpers";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

/** Edit; changing categoryId moves the subcategory (and its items) to another category. */
export const PATCH = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ perm: "categories.edit", write: true });
  const { categories, subcategories, menuItems } = await cols();
  const sub = await findOwned(subcategories, (await ctx.params).id, t.restaurantId, "Subcategory");
  const data = await patchBody(req, subcategorySchema.partial());
  const update: Record<string, unknown> = { ...data, updatedAt: new Date() };
  if (data.categoryId) {
    const cat = await findOwned(categories, data.categoryId, t.restaurantId, "Category");
    update.categoryId = cat._id;
    if (!cat._id.equals(sub.categoryId)) {
      await menuItems.updateMany({ restaurantId: t.restaurantId, subcategoryId: sub._id }, { $set: { categoryId: cat._id, updatedAt: new Date() } });
    }
  }
  await subcategories.updateOne({ _id: sub._id, restaurantId: t.restaurantId }, { $set: update });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "subcategory.update", { restaurantId: t.restaurantId, entityId: sub._id, meta: { fields: Object.keys(data) } });
  return { ok: true };
});

/** Delete: items are kept and moved directly under the parent category, unless delete_items is chosen. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ perm: "categories.edit", write: true });
  const { subcategories, menuItems } = await cols();
  const sub = await findOwned(subcategories, (await ctx.params).id, t.restaurantId, "Subcategory");
  const raw = await req.text();
  const { strategy } = z.object({ strategy: z.enum(["keep_items", "delete_items"]).default("keep_items") }).parse(raw ? JSON.parse(raw) : {});
  const now = new Date();
  const f = { restaurantId: t.restaurantId, subcategoryId: sub._id, deletedAt: null };
  if (strategy === "delete_items") await menuItems.updateMany(f, { $set: { deletedAt: now } });
  else await menuItems.updateMany(f, { $set: { subcategoryId: null, updatedAt: now } });
  await subcategories.updateOne({ _id: sub._id, restaurantId: t.restaurantId }, { $set: { deletedAt: now } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "subcategory.delete", { restaurantId: t.restaurantId, entityId: sub._id, meta: { name: sub.name, strategy } });
  return { ok: true };
});
