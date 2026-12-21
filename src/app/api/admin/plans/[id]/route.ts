import { body, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { planSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const id = oid((await ctx.params).id);
  const data = await body(req, planSchema);
  const { subscriptionPlans } = await cols();
  const r = id ? await subscriptionPlans.updateOne({ _id: id, deletedAt: null }, { $set: { ...data, updatedAt: new Date() } }) : null;
  if (!r?.matchedCount) throw notFound("Plan not found");
  await audit(user, "plan.update", { entityId: id, meta: { name: data.name } });
  return { ok: true };
});

/** Plans are soft-deleted; restaurants already on the plan keep their limits. */
export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireSuperAdmin();
  const id = oid((await ctx.params).id);
  const { subscriptionPlans } = await cols();
  const r = id ? await subscriptionPlans.updateOne({ _id: id }, { $set: { deletedAt: new Date(), isActive: false } }) : null;
  if (!r?.matchedCount) throw notFound("Plan not found");
  await audit(user, "plan.archive", { entityId: id });
  return { ok: true };
});
