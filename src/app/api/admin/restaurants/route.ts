import type { Filter } from "mongodb";
import { body, escapeRegex, pageParams, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { conflict } from "@/lib/errors";
import { adminRestaurantSchema } from "@/lib/validators";
import { createRestaurant, inviteUser } from "@/lib/restaurants";
import { computeSubscriptionState } from "@/lib/subscription-status";
import { getSettings } from "@/lib/settings";
import type { RestaurantDoc } from "@/lib/types";
import { audit } from "@/lib/audit";

export const GET = route(async (req) => {
  await requireSuperAdmin();
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip } = pageParams(req);
  const { restaurants, subscriptions, menuItems, scanAnalytics } = await cols();
  const filter: Filter<RestaurantDoc> = { deletedAt: null };
  const status = sp.get("status");
  if (status && ["active", "suspended", "archived"].includes(status)) filter.status = status as RestaurantDoc["status"];
  else filter.status = { $ne: "archived" };
  if (status === "all") delete filter.status;
  const q = sp.get("q")?.trim();
  if (q) {
    const rx = new RegExp(escapeRegex(q.slice(0, 80)), "i");
    filter.$or = [{ name: rx }, { slug: rx }, { city: rx }, { ownerName: rx }, { email: rx }, { mobile: rx }];
  }
  if (sp.get("city")) filter.city = new RegExp(`^${escapeRegex(sp.get("city")!.slice(0, 60))}$`, "i");
  if (sp.get("demo") === "1") filter.isDemo = true;
  const sortKey = ({ name: "name", created: "createdAt", city: "city" } as const)[sp.get("sort") as "name"] ?? "createdAt";
  const dir = sp.get("dir") === "asc" ? 1 : -1;

  const settings = await getSettings();
  const subFilter = sp.get("subscription");
  let items: RestaurantDoc[];
  let total: number;
  if (subFilter) {
    // Subscription state is computed, so filter in memory over the (bounded) matching set.
    const all = await restaurants.find(filter).sort({ [sortKey]: dir }).limit(5000).toArray();
    const subs = await subscriptions.find({ restaurantId: { $in: all.map((r) => r._id) } }).toArray();
    const matched = all.filter((r) => computeSubscriptionState(subs.find((s) => s.restaurantId.equals(r._id)), settings.expiringSoonDays).status === subFilter);
    total = matched.length;
    items = matched.slice(skip, skip + limit);
  } else {
    [items, total] = await Promise.all([restaurants.find(filter).sort({ [sortKey]: dir }).skip(skip).limit(limit).toArray(), restaurants.countDocuments(filter)]);
  }
  const ids = items.map((r) => r._id);
  const [subs, counts, scans] = await Promise.all([
    subscriptions.find({ restaurantId: { $in: ids } }).toArray(),
    menuItems.aggregate<{ _id: unknown; n: number }>([{ $match: { restaurantId: { $in: ids }, deletedAt: null } }, { $group: { _id: "$restaurantId", n: { $sum: 1 } } }]).toArray(),
    scanAnalytics.aggregate<{ _id: unknown; n: number }>([{ $match: { restaurantId: { $in: ids }, type: "visit" } }, { $group: { _id: "$restaurantId", n: { $sum: 1 } } }]).toArray(),
  ]);
  return {
    total,
    page,
    limit,
    items: items.map((r) => {
      const sub = subs.find((s) => s.restaurantId.equals(r._id));
      return {
        id: r._id, name: r.name, slug: r.slug, city: r.city, ownerName: r.ownerName, mobile: r.mobile, email: r.email, status: r.status, logo: r.logo,
        createdAt: r.createdAt, isDemo: !!r.isDemo,
        subscription: sub ? { expiryDate: sub.expiryDate, ...computeSubscriptionState(sub, settings.expiringSoonDays) } : null,
        itemCount: counts.find((c) => String(c._id) === String(r._id))?.n ?? 0,
        scanCount: scans.find((c) => String(c._id) === String(r._id))?.n ?? 0,
      };
    }),
  };
});

export const POST = route(async (req) => {
  const { user } = await requireSuperAdmin();
  const data = await body(req, adminRestaurantSchema);
  const { ownerPhone, ownerEmail, planId, trialDays, slug, ...profile } = data;
  // Check the owner's login number before creating anything, so a conflict leaves no half-created restaurant.
  if (ownerPhone && (await (await cols()).users.findOne({ phone: ownerPhone, deletedAt: null }))) {
    throw conflict("This WhatsApp number is already registered with another account");
  }
  const r = await createRestaurant({ ...profile, slug: slug || undefined }, { planId: planId ? oid(planId) : null, trialDays });
  let invite = null;
  if (ownerPhone) {
    invite = await inviteUser({ phone: ownerPhone, email: ownerEmail || "", name: profile.ownerName || profile.name, role: "RESTAURANT_OWNER", restaurantId: r._id });
  }
  await audit(user, "restaurant.create", { restaurantId: r._id, entityId: r._id, meta: { name: r.name, slug: r.slug } });
  return { id: r._id, slug: r.slug, invite: invite ? { link: invite.link, emailed: invite.emailed, expiresAt: invite.expiresAt, phone: invite.phone } : null };
});
