import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { HttpError } from "@/lib/errors";

/**
 * Tells the public menu whether the signed-in user may edit this restaurant's dishes in place
 * (owner, or staff with menu.edit, of the restaurant with this slug). Guests get { canEdit: false }.
 */
export const GET = route(async (req) => {
  const slug = req.nextUrl.searchParams.get("slug") ?? "";
  let t;
  try {
    t = await requireTenant();
  } catch (e) {
    if (e instanceof HttpError) return { canEdit: false };
    throw e;
  }
  if (t.restaurant.slug !== slug || !t.can("menu.edit") || t.readOnlyReason) return { canEdit: false };
  const { categories, subcategories, menuItems } = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [cats, subs, hidden] = await Promise.all([
    categories.find(f, { projection: { name: 1, description: 1, translations: 1, image: 1, isActive: 1 } }).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    subcategories.find(f, { projection: { name: 1, categoryId: 1, translations: 1, isActive: 1 } }).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    // Hidden dishes are not on the public menu, so owner mode lists them to show them again.
    menuItems.find({ ...f, isActive: false }, { projection: { name: 1, price: 1, image: 1 } }).sort({ sortOrder: 1, createdAt: 1 }).limit(500).toArray(),
  ]);
  return {
    canEdit: true,
    canEditCategories: t.can("categories.edit"),
    multilingual: t.limits.multilingual,
    cats: cats.map((c) => ({ _id: c._id.toString(), name: c.name, description: c.description ?? "", translations: c.translations ?? {}, image: c.image ?? null, isActive: c.isActive !== false })),
    subs: subs.map((s) => ({ _id: s._id.toString(), name: s.name, categoryId: s.categoryId.toString(), translations: s.translations ?? {}, isActive: s.isActive !== false })),
    hidden: hidden.map((i) => ({ id: i._id.toString(), name: i.name, price: i.price, image: i.image?.url ?? null })),
  };
});
