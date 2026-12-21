import "server-only";
import { cols } from "./db";
import { computeSubscriptionState } from "./subscription-status";
import { getSettings } from "./settings";

export async function getPlatformStats() {
  const c = await cols();
  const settings = await getSettings();
  const [total, active, suspended, archived, items, scans, subs, revenue, recent] = await Promise.all([
    c.restaurants.countDocuments({ deletedAt: null, status: { $ne: "archived" } }),
    c.restaurants.countDocuments({ deletedAt: null, status: "active" }),
    c.restaurants.countDocuments({ deletedAt: null, status: "suspended" }),
    c.restaurants.countDocuments({ deletedAt: null, status: "archived" }),
    c.menuItems.countDocuments({ deletedAt: null }),
    c.scanAnalytics.countDocuments({ type: "visit" }),
    c.subscriptions.find({}).toArray(),
    c.payments.aggregate<{ _id: null; total: number }>([{ $group: { _id: null, total: { $sum: "$amount" } } }]).toArray(),
    c.restaurants.find({ deletedAt: null }).sort({ createdAt: -1 }).limit(5).project({ name: 1, slug: 1, city: 1, createdAt: 1, status: 1 }).toArray(),
  ]);
  const states = subs.map((s) => ({ s, st: computeSubscriptionState(s, settings.expiringSoonDays) }));
  const restaurants = await c.restaurants.find({ _id: { $in: states.filter((x) => x.st.status === "expiring_soon").map((x) => x.s.restaurantId) } }, { projection: { name: 1, slug: 1 } }).toArray();
  return {
    restaurants: { total, active, inactive: suspended, archived },
    menuItems: items,
    totalScans: scans,
    subscriptions: {
      active: states.filter((x) => ["active", "trial", "expiring_soon"].includes(x.st.status)).length,
      expired: states.filter((x) => x.st.status === "expired").length,
      suspended: states.filter((x) => x.st.status === "suspended").length,
      trial: states.filter((x) => x.st.status === "trial").length,
    },
    upcomingRenewals: states
      .filter((x) => x.st.status === "expiring_soon")
      .map((x) => ({ restaurantId: x.s.restaurantId, name: restaurants.find((r) => r._id.equals(x.s.restaurantId))?.name ?? "", expiryDate: x.s.expiryDate, daysLeft: x.st.daysLeft }))
      .sort((a, b) => +new Date(a.expiryDate) - +new Date(b.expiryDate)),
    revenue: revenue[0]?.total ?? 0,
    recent,
  };
}
