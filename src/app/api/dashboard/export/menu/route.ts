import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { buildWorkbook } from "@/lib/excel";

const FOOD = { veg: "Veg", nonveg: "Non-Veg", egg: "Egg" } as const;

export const GET = route(async () => {
  const t = await requireTenant();
  const c = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [cats, subs, items] = await Promise.all([
    c.categories.find(f).sort({ sortOrder: 1 }).toArray(),
    c.subcategories.find(f).toArray(),
    c.menuItems.find(f).sort({ sortOrder: 1 }).toArray(),
  ]);
  const rows: (string | number)[][] = [];
  for (const cat of cats) {
    for (const i of items.filter((x) => x.categoryId.equals(cat._id))) {
      const half = i.variants.find((v) => v.name.toLowerCase() === "half");
      const full = i.variants.find((v) => v.name.toLowerCase() === "full");
      rows.push([
        cat.name, i.subcategoryId ? subs.find((s) => s._id.equals(i.subcategoryId!))?.name ?? "" : "", i.name, i.description, FOOD[i.foodType],
        i.price, half?.price ?? "", full?.price ?? "", i.isAvailable ? "Yes" : "No", i.translations?.hi?.name ?? "", i.translations?.mr?.name ?? "",
      ]);
    }
  }
  const buf = await buildWorkbook(rows);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${t.restaurant.slug}-menu.xlsx"`,
    },
  });
});
