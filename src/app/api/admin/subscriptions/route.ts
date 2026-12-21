import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { computeSubscriptionState } from "@/lib/subscription-status";
import { getSettings } from "@/lib/settings";

export const GET = route(async (req) => {
  await requireSuperAdmin();
  const status = req.nextUrl.searchParams.get("status");
  const { subscriptions, restaurants, subscriptionPlans, payments } = await cols();
  const settings = await getSettings();
  const [subs, rests, plans, recentPayments] = await Promise.all([
    subscriptions.find({}).sort({ expiryDate: 1 }).limit(5000).toArray(),
    restaurants.find({ deletedAt: null }, { projection: { name: 1, slug: 1, status: 1, city: 1 } }).toArray(),
    subscriptionPlans.find({}).toArray(),
    payments.find({}).sort({ paidAt: -1 }).limit(20).toArray(),
  ]);
  const rows = subs
    .map((s) => {
      const r = rests.find((x) => x._id.equals(s.restaurantId));
      if (!r) return null;
      const state = computeSubscriptionState(s, settings.expiringSoonDays);
      return {
        id: s._id, restaurantId: r._id, restaurant: r.name, slug: r.slug, city: r.city, restaurantStatus: r.status,
        plan: plans.find((p) => s.planId && p._id.equals(s.planId))?.name ?? "—", billingCycle: s.billingCycle,
        startDate: s.startDate, expiryDate: s.expiryDate, amount: s.amount, ...state,
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && (!status || x.status === status));
  return {
    items: rows,
    recentPayments: recentPayments.map((p) => ({ ...p, restaurant: rests.find((r) => r._id.equals(p.restaurantId))?.name ?? "(deleted)" })),
  };
});
