import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { planSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  await requireSuperAdmin();
  const { subscriptionPlans, subscriptions } = await cols();
  const plans = await subscriptionPlans.find({ deletedAt: null }).sort({ priceMonthly: 1 }).toArray();
  const usage = await subscriptions.aggregate<{ _id: ObjectId; n: number }>([{ $group: { _id: "$planId", n: { $sum: 1 } } }]).toArray();
  return { items: plans.map((p) => ({ ...p, restaurants: usage.find((u) => u._id && p._id.equals(u._id))?.n ?? 0 })) };
});

export const POST = route(async (req) => {
  const { user } = await requireSuperAdmin();
  const data = await body(req, planSchema);
  const now = new Date();
  const { subscriptionPlans } = await cols();
  const doc = { _id: new ObjectId(), ...data, createdAt: now, updatedAt: now, deletedAt: null };
  await subscriptionPlans.insertOne(doc);
  await audit(user, "plan.create", { entityId: doc._id, meta: { name: data.name } });
  return { id: doc._id };
});
