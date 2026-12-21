import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { forbidden } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { menuItemSchema } from "@/lib/validators";
import { findOwned } from "@/lib/tenant-helpers";
import { resolvePlacement } from "@/lib/items";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  const t = await requireTenant();
  const item = await findOwned((await cols()).menuItems, (await ctx.params).id, t.restaurantId, "Menu item");
  return { item };
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ write: true });
  const { menuItems } = await cols();
  const item = await findOwned(menuItems, (await ctx.params).id, t.restaurantId, "Menu item");
  const raw = await req.json().catch(() => ({}));
  const keys = Object.keys(raw ?? {});
  const quickOnly = keys.length > 0 && keys.every((k) => ["isAvailable", "isTodaySpecial"].includes(k));
  if (!t.can("menu.edit") && !(quickOnly && t.can("availability.edit"))) throw forbidden();
  // Validate the merged document so cross-field rules (discount < price) still apply.
  const merged = menuItemSchema.parse({
    ...item, categoryId: item.categoryId.toHexString(), subcategoryId: item.subcategoryId?.toHexString() ?? null, ...raw,
  });
  const update: Record<string, unknown> = { updatedAt: new Date() };
  for (const k of keys) if (k in merged) update[k] = (merged as Record<string, unknown>)[k];
  if ("categoryId" in raw || "subcategoryId" in raw) Object.assign(update, await resolvePlacement(t.restaurantId, merged.categoryId, merged.subcategoryId));
  await menuItems.updateOne({ _id: item._id, restaurantId: t.restaurantId }, { $set: update });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, quickOnly ? "item.quick_update" : "item.update", { restaurantId: t.restaurantId, entityId: item._id, meta: { fields: keys } });
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const t = await requireTenant({ perm: "menu.edit", write: true });
  const { menuItems } = await cols();
  const item = await findOwned(menuItems, (await ctx.params).id, t.restaurantId, "Menu item");
  await menuItems.updateOne({ _id: item._id, restaurantId: t.restaurantId }, { $set: { deletedAt: new Date() } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "item.delete", { restaurantId: t.restaurantId, entityId: item._id, meta: { name: item.name } });
  return { ok: true };
});
