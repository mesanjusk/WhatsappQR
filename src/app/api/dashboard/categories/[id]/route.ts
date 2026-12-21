import { z } from "zod";
import { patchBody, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { badRequest, HttpError, notFound } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { categorySchema, objectId } from "@/lib/validators";
import { findOwned } from "@/lib/tenant-helpers";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ perm: "categories.edit", write: true });
  const { categories } = await cols();
  const cat = await findOwned(categories, (await ctx.params).id, t.restaurantId, "Category");
  const data = await patchBody(req, categorySchema.partial());
  await categories.updateOne({ _id: cat._id, restaurantId: t.restaurantId }, { $set: { ...data, updatedAt: new Date() } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "category.update", { restaurantId: t.restaurantId, entityId: cat._id, meta: { fields: Object.keys(data) } });
  return { ok: true };
});

/**
 * Safe delete. If the category still has subcategories or items, the client
 * must choose: move them to another category, or delete them as well.
 */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ perm: "categories.edit", write: true });
  const { categories, subcategories, menuItems } = await cols();
  const cat = await findOwned(categories, (await ctx.params).id, t.restaurantId, "Category");
  const raw = await req.text();
  const opts = z
    .object({ strategy: z.enum(["move", "delete_all"]).optional(), targetCategoryId: objectId.optional() })
    .parse(raw ? JSON.parse(raw) : {});
  const f = { restaurantId: t.restaurantId, categoryId: cat._id, deletedAt: null };
  const [subCount, itemCount] = await Promise.all([subcategories.countDocuments(f), menuItems.countDocuments(f)]);
  const now = new Date();
  if ((subCount || itemCount) && !opts.strategy) {
    throw new HttpError(409, `This category has ${subCount} subcategories and ${itemCount} items. Move them or delete them too.`, { subCount, itemCount });
  }
  if (opts.strategy === "move") {
    const targetId = oid(opts.targetCategoryId);
    if (!targetId || targetId.equals(cat._id)) throw badRequest("Choose a different category to move items into");
    const target = await categories.findOne({ _id: targetId, restaurantId: t.restaurantId, deletedAt: null });
    if (!target) throw notFound("Target category not found");
    await subcategories.updateMany(f, { $set: { categoryId: target._id, updatedAt: now } });
    await menuItems.updateMany(f, { $set: { categoryId: target._id, updatedAt: now } });
  } else if (opts.strategy === "delete_all") {
    await subcategories.updateMany(f, { $set: { deletedAt: now } });
    await menuItems.updateMany(f, { $set: { deletedAt: now } });
  }
  await categories.updateOne({ _id: cat._id, restaurantId: t.restaurantId }, { $set: { deletedAt: now } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "category.delete", { restaurantId: t.restaurantId, entityId: cat._id, meta: { name: cat.name, ...opts, subCount, itemCount } });
  return { ok: true };
});
