import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";

export const GET = route(async () => {
  const t = await requireTenant();
  const { subscriptionPlans, payments } = await cols();
  return {
    subscription: t.subscription,
    state: t.subState,
    limits: t.limits,
    plan: t.subscription?.planId ? await subscriptionPlans.findOne({ _id: t.subscription.planId }, { projection: { name: 1, priceMonthly: 1, priceYearly: 1 } }) : null,
    payments: t.isOwner
      ? await payments.find({ restaurantId: t.restaurantId }, { projection: { amount: 1, method: 1, reference: 1, paidAt: 1 } }).sort({ paidAt: -1 }).limit(50).toArray()
      : [],
  };
});
