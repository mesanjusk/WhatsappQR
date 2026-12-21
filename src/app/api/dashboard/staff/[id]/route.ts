import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { revokeUserSessions } from "@/lib/auth/session";
import { STAFF_PERMISSIONS } from "@/lib/types";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

async function loadStaff(ctx: Ctx, restaurantId: import("mongodb").ObjectId) {
  const id = oid((await ctx.params).id);
  const u = id ? await (await cols()).users.findOne({ _id: id, restaurantId, role: "RESTAURANT_STAFF", deletedAt: null }) : null;
  if (!u) throw notFound("Staff member not found");
  return u;
}

export const PATCH = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ ownerOnly: true, write: true });
  const u = await loadStaff(ctx, t.restaurantId);
  const data = await body(
    req,
    z.object({ name: z.string().trim().min(2).max(100).optional(), permissions: z.array(z.enum(STAFF_PERMISSIONS)).optional(), status: z.enum(["active", "disabled"]).optional() }),
  );
  if (data.status === "active" && !u.passwordHash) delete data.status;
  await (await cols()).users.updateOne({ _id: u._id, restaurantId: t.restaurantId }, { $set: { ...data, updatedAt: new Date() } });
  if (data.permissions || data.status === "disabled") await revokeUserSessions(u._id);
  await audit(t.user, "staff.update", { restaurantId: t.restaurantId, entityId: u._id, meta: data });
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const t = await requireTenant({ ownerOnly: true, write: true });
  const u = await loadStaff(ctx, t.restaurantId);
  await (await cols()).users.updateOne(
    { _id: u._id, restaurantId: t.restaurantId },
    { $set: { deletedAt: new Date(), status: "disabled", email: u.email ? `deleted+${u._id}+${u.email}` : "", phone: "", deletedPhone: u.phone } },
  );
  await revokeUserSessions(u._id);
  await audit(t.user, "staff.remove", { restaurantId: t.restaurantId, entityId: u._id, meta: { phone: u.phone } });
  return { ok: true };
});
