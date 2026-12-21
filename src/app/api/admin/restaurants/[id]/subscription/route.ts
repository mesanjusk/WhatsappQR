import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { loadRestaurantParam } from "@/lib/admin-load";
import { extendSchema, subscriptionSchema } from "@/lib/validators";
import { computeSubscriptionState } from "@/lib/subscription-status";
import { getSettings } from "@/lib/settings";
import { revalidateMenu } from "@/lib/public-menu";
import { notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, ctx) => {
  await requireSuperAdmin();
  const r = await loadRestaurantParam(ctx.params);
  const { subscriptions, payments, subscriptionPlans } = await cols();
  const sub = await subscriptions.findOne({ restaurantId: r._id });
  const settings = await getSettings();
  return {
    subscription: sub,
    state: computeSubscriptionState(sub, settings.expiringSoonDays),
    plan: sub?.planId ? await subscriptionPlans.findOne({ _id: sub.planId }) : null,
    payments: await payments.find({ restaurantId: r._id }).sort({ paidAt: -1 }).limit(100).toArray(),
  };
});

export const PUT = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const r = await loadRestaurantParam(ctx.params);
  const data = await body(req, subscriptionSchema);
  const { subscriptions, subscriptionPlans } = await cols();
  const planId = data.planId ? oid(data.planId) : null;
  if (planId && !(await subscriptionPlans.findOne({ _id: planId }))) throw notFound("Plan not found");
  const now = new Date();
  await subscriptions.updateOne(
    { restaurantId: r._id },
    { $set: { ...data, planId, updatedAt: now }, $setOnInsert: { _id: new ObjectId(), restaurantId: r._id, createdAt: now } },
    { upsert: true },
  );
  await revalidateMenu(r._id);
  await audit(user, "subscription.update", { restaurantId: r._id, meta: { ...data, planId: data.planId } });
  return { ok: true };
});

/** Extend: adds months/days from the later of today or the current expiry. */
export const POST = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const r = await loadRestaurantParam(ctx.params);
  const { months, days } = await body(req, extendSchema);
  const { subscriptions } = await cols();
  const sub = await subscriptions.findOne({ restaurantId: r._id });
  if (!sub) throw notFound("No subscription found. Save a subscription first.");
  const base = new Date(Math.max(Date.now(), sub.expiryDate.getTime()));
  base.setMonth(base.getMonth() + months);
  base.setDate(base.getDate() + days);
  await subscriptions.updateOne({ _id: sub._id }, { $set: { expiryDate: base, isTrial: false, isSuspended: false, updatedAt: new Date() } });
  await revalidateMenu(r._id);
  await audit(user, "subscription.extend", { restaurantId: r._id, meta: { months, days, newExpiry: base } });
  return { ok: true, expiryDate: base };
});
