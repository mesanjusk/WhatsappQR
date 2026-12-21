import { ObjectId, type Filter } from "mongodb";
import { body, escapeRegex, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { assertLimit, requireTenant } from "@/lib/auth/guards";
import { menuItemSchema } from "@/lib/validators";
import { nextSortOrder } from "@/lib/tenant-helpers";
import { resolvePlacement } from "@/lib/items";
import { revalidateMenu } from "@/lib/public-menu";
import type { MenuItemDoc } from "@/lib/types";
import { audit } from "@/lib/audit";

export const GET = route(async (req) => {
  const t = await requireTenant();
  const sp = req.nextUrl.searchParams;
  const filter: Filter<MenuItemDoc> = { restaurantId: t.restaurantId, deletedAt: null };
  const q = sp.get("q")?.trim();
  if (q) filter.name = new RegExp(escapeRegex(q.slice(0, 80)), "i");
  const cat = oid(sp.get("categoryId"));
  if (cat) filter.categoryId = cat;
  const sub = sp.get("subcategoryId");
  if (sub === "none") filter.subcategoryId = null;
  else if (oid(sub)) filter.subcategoryId = oid(sub)!;
  const ft = sp.get("foodType");
  if (ft && ["veg", "nonveg", "egg"].includes(ft)) filter.foodType = ft as MenuItemDoc["foodType"];
  const st = sp.get("status");
  if (st === "available") filter.isAvailable = true;
  if (st === "soldout") filter.isAvailable = false;
  if (st === "hidden") filter.isActive = false;
  if (st === "special") filter.isTodaySpecial = true;
  const { menuItems } = await cols();
  const items = await menuItems.find(filter).sort({ sortOrder: 1, createdAt: 1 }).limit(3000).toArray();
  return { items, total: items.length };
});

export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "menu.edit", write: true });
  const data = await body(req, menuItemSchema);
  await assertLimit(t, "items");
  const placement = await resolvePlacement(t.restaurantId, data.categoryId, data.subcategoryId);
  const { menuItems } = await cols();
  const now = new Date();
  const doc: MenuItemDoc = {
    ...data,
    ...placement,
    _id: new ObjectId(),
    restaurantId: t.restaurantId,
    sortOrder: await nextSortOrder(menuItems, { restaurantId: t.restaurantId, categoryId: placement.categoryId, deletedAt: null }),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  await menuItems.insertOne(doc);
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "item.create", { restaurantId: t.restaurantId, entityId: doc._id, meta: { name: doc.name } });
  return { id: doc._id, item: doc };
});
