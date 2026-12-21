import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { audit } from "@/lib/audit";

/** Full JSON backup of the restaurant's own data (no user credentials). */
export const GET = route(async () => {
  const t = await requireTenant({ ownerOnly: true });
  const c = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [categories, subcategories, menuItems, theme, qrCodes] = await Promise.all([
    c.categories.find(f).toArray(), c.subcategories.find(f).toArray(), c.menuItems.find(f).toArray(), c.themes.findOne({ restaurantId: t.restaurantId }), c.qrCodes.find(f).toArray(),
  ]);
  await audit(t.user, "restaurant.backup_export", { restaurantId: t.restaurantId });
  const payload = { format: "skqrmenu-backup", version: 1, exportedAt: new Date(), restaurant: t.restaurant, theme, categories, subcategories, menuItems, qrCodes };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${t.restaurant.slug}-backup-${new Date().toISOString().slice(0, 10)}.json"` },
  });
});
