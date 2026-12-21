import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { badRequest, notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { revokeUserSessions } from "@/lib/auth/session";
import { STAFF_PERMISSIONS } from "@/lib/types";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ userId: string }> };

async function load(ctx: Ctx) {
  const id = oid((await ctx.params).userId);
  const { users } = await cols();
  const u = id ? await users.findOne({ _id: id, deletedAt: null }) : null;
  if (!u) throw notFound("User not found");
  return u;
}

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const target = await load(ctx);
  const data = await body(
    req,
    z.object({
      status: z.enum(["active", "disabled"]).optional(),
      name: z.string().trim().min(2).max(100).optional(),
      role: z.enum(["RESTAURANT_OWNER", "RESTAURANT_STAFF"]).optional(),
      permissions: z.array(z.enum(STAFF_PERMISSIONS)).optional(),
    }),
  );
  if (target._id.equals(user._id)) throw badRequest("You cannot change your own account here");
  if (target.role === "SUPER_ADMIN") throw badRequest("Super admin accounts cannot be changed here");
  if (data.status === "active" && !target.passwordHash) throw badRequest("This user has not accepted the invitation yet");
  const { users } = await cols();
  await users.updateOne({ _id: target._id }, { $set: { ...data, updatedAt: new Date() } });
  if (data.status === "disabled" || data.role || data.permissions) await revokeUserSessions(target._id);
  await audit(user, "user.update", { restaurantId: target.restaurantId, entityId: target._id, meta: data });
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireSuperAdmin();
  const target = await load(ctx);
  if (target.role === "SUPER_ADMIN") throw badRequest("Super admin accounts cannot be removed here");
  const { users } = await cols();
  await users.updateOne({ _id: target._id }, { $set: { deletedAt: new Date(), status: "disabled", email: target.email ? `deleted+${target._id}+${target.email}` : "", phone: "", deletedPhone: target.phone } });
  await revokeUserSessions(target._id);
  await audit(user, "user.remove", { restaurantId: target.restaurantId, entityId: target._id, meta: { phone: target.phone, email: target.email } });
  return { ok: true };
});
