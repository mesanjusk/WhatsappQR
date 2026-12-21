import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import type { ObjectId } from "mongodb";
import { cols } from "./db";
import { getSettings } from "./settings";
import { computeSubscriptionState } from "./subscription-status";
import { themeOrDefault } from "./themes";
import type { FoodType, ImageRef, LangCode, OpeningHours, PriceVariant, RestaurantDoc, ThemeSettings, Translations } from "./types";
import { enabledOrderTypes, orderingOrDefault, waDigits, type OrderingSettings } from "./ordering";

export interface PublicCategory {
  id: string;
  name: string;
  description: string;
  translations: Translations;
  image: ImageRef | null;
  subcategories: { id: string; name: string; translations: Translations }[];
}
export interface PublicItem {
  id: string;
  categoryId: string;
  subcategoryId: string | null;
  name: string;
  description: string;
  translations: Translations;
  image: ImageRef | null;
  price: number;
  discountPrice: number | null;
  variants: PriceVariant[];
  foodType: FoodType;
  spicyLevel: number;
  dietary: string[];
  allergens: string[];
  isBestseller: boolean;
  isChefSpecial: boolean;
  isTodaySpecial: boolean;
  isAvailable: boolean;
}
export interface PublicRestaurant {
  id: string;
  name: string;
  slug: string;
  description: string;
  type: string;
  logo: ImageRef | null;
  cover: ImageRef | null;
  address: string;
  city: string;
  state: string;
  pincode: string;
  mapsUrl: string;
  mobile: string;
  whatsapp: string;
  hours: OpeningHours;
  languages: LangCode[];
  defaultLanguage: LangCode;
  /** WhatsApp ordering, or null when the restaurant has it switched off. */
  ordering: OrderingSettings | null;
}
export interface PublicMenu {
  restaurant: PublicRestaurant;
  theme: ThemeSettings;
  categories: PublicCategory[];
  items: PublicItem[];
  tables: Record<string, string>;
}

export type MenuLookup =
  | { kind: "ok"; menu: PublicMenu }
  | { kind: "unavailable"; restaurant: Pick<PublicRestaurant, "name" | "logo" | "mobile" | "whatsapp" | "slug"> }
  | { kind: "redirect"; slug: string }
  | { kind: "not_found" };

/** Ordering is offered only when switched on and a WhatsApp number is available. */
function publicOrdering(o: RestaurantDoc["ordering"], restaurantWhatsapp: string): OrderingSettings | null {
  const s = orderingOrDefault(o);
  const number = s.whatsappNumber || restaurantWhatsapp;
  if (!s.whatsappEnabled || !waDigits(number) || !enabledOrderTypes(s).length) return null;
  return { ...s, whatsappNumber: number };
}

export const menuTag = (slug: string) => `menu-slug:${slug}`;

/** Loads the full menu for a restaurant (also used for dashboard previews). */
export async function loadMenuData(restaurantId: ObjectId, opts: { includeHidden?: boolean } = {}): Promise<PublicMenu | null> {
  const c = await cols();
  const r = await c.restaurants.findOne({ _id: restaurantId, deletedAt: null });
  if (!r) return null;
  const activeOnly = opts.includeHidden ? {} : { isActive: true };
  const [cats, subs, items, theme, tables] = await Promise.all([
    c.categories.find({ restaurantId, deletedAt: null, ...activeOnly }).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    c.subcategories.find({ restaurantId, deletedAt: null, ...activeOnly }).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    c.menuItems
      .find({ restaurantId, deletedAt: null, ...activeOnly })
      .project<Record<string, unknown>>({ createdAt: 0, updatedAt: 0, deletedAt: 0, restaurantId: 0, isActive: 0, isDemo: 0 })
      .sort({ sortOrder: 1, createdAt: 1 })
      .toArray(),
    c.themes.findOne({ restaurantId }),
    c.qrCodes.find({ restaurantId, type: "table", deletedAt: null, isActive: true }, { projection: { tableCode: 1, label: 1 } }).toArray(),
  ]);
  const catIds = new Set(cats.map((x) => x._id.toHexString()));
  const subIds = new Set(subs.map((x) => x._id.toHexString()));
  return {
    restaurant: {
      id: r._id.toHexString(), name: r.name, slug: r.slug, description: r.description, type: r.type, logo: r.logo, cover: r.cover,
      address: r.address, city: r.city, state: r.state, pincode: r.pincode, mapsUrl: r.mapsUrl, mobile: r.mobile, whatsapp: r.whatsapp,
      hours: r.hours, languages: r.languages?.length ? r.languages : ["en"], defaultLanguage: r.defaultLanguage || "en",
      ordering: publicOrdering(r.ordering, r.whatsapp),
    },
    theme: themeOrDefault(theme ? stripTheme(theme) : null),
    tables: Object.fromEntries(tables.filter((q) => q.tableCode).map((q) => [q.tableCode!, q.label])),
    categories: cats.map((cat) => ({
      id: cat._id.toHexString(), name: cat.name, description: cat.description || "", translations: cat.translations || {}, image: cat.image,
      subcategories: subs
        .filter((s) => s.categoryId.equals(cat._id))
        .map((s) => ({ id: s._id.toHexString(), name: s.name, translations: s.translations || {} })),
    })),
    items: items
      .filter((i) => catIds.has(String(i.categoryId)))
      .map((i) => ({
        id: String(i._id), categoryId: String(i.categoryId),
        subcategoryId: i.subcategoryId && subIds.has(String(i.subcategoryId)) ? String(i.subcategoryId) : null,
        name: i.name as string, description: (i.description as string) || "", translations: (i.translations as Translations) || {},
        image: (i.image as ImageRef) ?? null, price: i.price as number, discountPrice: (i.discountPrice as number) ?? null,
        variants: (i.variants as PriceVariant[]) || [], foodType: i.foodType as FoodType, spicyLevel: (i.spicyLevel as number) || 0,
        dietary: (i.dietary as string[]) || [], allergens: (i.allergens as string[]) || [],
        isBestseller: !!i.isBestseller, isChefSpecial: !!i.isChefSpecial, isTodaySpecial: !!i.isTodaySpecial, isAvailable: i.isAvailable !== false,
      })),
  };
}

async function lookup(slug: string): Promise<MenuLookup> {
  const c = await cols();
  const r = await c.restaurants.findOne({ slug, deletedAt: null }, { projection: { _id: 1, status: 1, expiryBehaviour: 1, name: 1, logo: 1, mobile: 1, whatsapp: 1, slug: 1 } });
  if (!r) {
    const old = await c.restaurants.findOne({ previousSlugs: slug, deletedAt: null, status: { $ne: "archived" } }, { projection: { slug: 1 } });
    return old ? { kind: "redirect", slug: old.slug } : { kind: "not_found" };
  }
  if (r.status === "archived") return { kind: "not_found" };
  const basic = { name: r.name, logo: r.logo, mobile: r.mobile, whatsapp: r.whatsapp, slug: r.slug };
  if (r.status === "suspended") return { kind: "unavailable", restaurant: basic };
  const settings = await getSettings();
  const sub = await c.subscriptions.findOne({ restaurantId: r._id });
  const state = computeSubscriptionState(sub, settings.expiringSoonDays);
  const behaviour = !r.expiryBehaviour || r.expiryBehaviour === "default" ? settings.expiryBehaviour : r.expiryBehaviour;
  if (state.blocked && behaviour === "unavailable") return { kind: "unavailable", restaurant: basic };
  const menu = await loadMenuData(r._id);
  return menu ? { kind: "ok", menu } : { kind: "not_found" };
}

/** Cached public lookup; invalidated on every menu mutation via revalidateMenu(). */
/** Tag shared by every cached public menu (platform-wide setting changes). */
export const ALL_MENUS_TAG = "menus-all";

export function getPublicMenu(slug: string): Promise<MenuLookup> {
  return unstable_cache(() => lookup(slug), ["public-menu-v1", slug], { tags: [menuTag(slug), ALL_MENUS_TAG], revalidate: 300 })();
}

export async function revalidateMenu(restaurantId: ObjectId) {
  const { restaurants } = await cols();
  const r = await restaurants.findOne({ _id: restaurantId }, { projection: { slug: 1, previousSlugs: 1 } });
  if (!r) return;
  for (const s of [r.slug, ...(r.previousSlugs || [])]) {
    try {
      revalidateTag(menuTag(s), { expire: 0 });
    } catch (e) {
      // revalidateTag is unavailable outside a request (e.g. scripts); ignore.
      void e;
    }
  }
}

function stripTheme(t: ThemeSettings & { _id?: unknown; restaurantId?: unknown; createdAt?: unknown; updatedAt?: unknown; deletedAt?: unknown }): ThemeSettings {
  const { preset, layout, primaryColor, secondaryColor, backgroundColor, textColor, fontStyle, headerStyle, showImages, showDescriptions, footerText, mode } = t;
  return { preset, layout, primaryColor, secondaryColor, backgroundColor, textColor, fontStyle, headerStyle, showImages, showDescriptions, footerText, mode };
}
