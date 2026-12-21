import { body, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { badRequest, forbidden } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { bulkItemsSchema } from "@/lib/validators";
import { resolvePlacement } from "@/lib/items";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

const round = (n: number, r: boolean) => (r ? Math.round(n) : Math.round(n * 100) / 100);

export const POST = route(async (req) => {
  const t = await requireTenant({ write: true });
  const data = await body(req, bulkItemsSchema);
  const quick = data.action === "availability" || data.action === "special";
  if (!t.can("menu.edit") && !(quick && t.can("availability.edit"))) throw forbidden();
  const { menuItems } = await cols();
  const ids = data.ids.map((i) => oid(i)!).filter(Boolean);
  // restaurantId in every filter: ids from another tenant simply never match.
  const f = { _id: { $in: ids }, restaurantId: t.restaurantId, deletedAt: null };
  const now = new Date();
  let modified = 0;
  switch (data.action) {
    case "availability":
      modified = (await menuItems.updateMany(f, { $set: { isAvailable: data.isAvailable, updatedAt: now } })).modifiedCount;
      break;
    case "active":
      modified = (await menuItems.updateMany(f, { $set: { isActive: data.isActive, updatedAt: now } })).modifiedCount;
      break;
    case "special":
      modified = (await menuItems.updateMany(f, { $set: { isTodaySpecial: data.isTodaySpecial, updatedAt: now } })).modifiedCount;
      break;
    case "delete":
      modified = (await menuItems.updateMany(f, { $set: { deletedAt: now } })).modifiedCount;
      break;
    case "move": {
      const placement = await resolvePlacement(t.restaurantId, data.categoryId, data.subcategoryId);
      modified = (await menuItems.updateMany(f, { $set: { ...placement, updatedAt: now } })).modifiedCount;
      break;
    }
    case "price": {
      const items = await menuItems.find(f).toArray();
      const apply = (p: number) => {
        const next = data.mode === "percent" ? p * (1 + data.value / 100) : p + data.value;
        return Math.max(0, round(next, data.round));
      };
      if (data.mode === "percent" && data.value < -90) throw badRequest("A price decrease of more than 90% is not allowed");
      const ops = items.map((i) => {
        const price = apply(i.price);
        const discount = i.discountPrice != null ? apply(i.discountPrice) : null;
        return {
          updateOne: {
            filter: { _id: i._id, restaurantId: t.restaurantId },
            update: {
              $set: {
                price,
                discountPrice: discount != null && discount < price ? discount : null,
                variants: i.variants.map((v) => {
                  const vp = apply(v.price);
                  const vd = v.discountPrice != null ? apply(v.discountPrice) : null;
                  return { ...v, price: vp, discountPrice: vd != null && vd < vp ? vd : null };
                }),
                updatedAt: now,
              },
            },
          },
        };
      });
      if (ops.length) modified = (await menuItems.bulkWrite(ops)).modifiedCount;
      break;
    }
  }
  await revalidateMenu(t.restaurantId);
  await audit(t.user, `item.bulk_${data.action}`, { restaurantId: t.restaurantId, meta: { count: ids.length, modified } });
  return { ok: true, modified };
});
