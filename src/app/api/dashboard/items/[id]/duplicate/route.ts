import { ObjectId } from "mongodb";
import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { assertLimit, requireTenant } from "@/lib/auth/guards";
import { findOwned } from "@/lib/tenant-helpers";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const t = await requireTenant({ perm: "menu.edit", write: true });
  await assertLimit(t, "items");
  const { menuItems } = await cols();
  const item = await findOwned(menuItems, (await ctx.params).id, t.restaurantId, "Menu item");
  const now = new Date();
  const copy = { ...item, _id: new ObjectId(), name: `${item.name} (copy)`.slice(0, 150), isActive: false, sortOrder: item.sortOrder + 1, createdAt: now, updatedAt: now };
  delete (copy as { isDemo?: boolean }).isDemo;
  await menuItems.insertOne(copy);
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "item.duplicate", { restaurantId: t.restaurantId, entityId: copy._id, meta: { from: item._id } });
  return { id: copy._id };
});
