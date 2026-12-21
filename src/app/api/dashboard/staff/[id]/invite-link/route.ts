import { route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { issueToken } from "@/lib/tokens";
import { audit } from "@/lib/audit";

/** New invitation link (pending staff) or password-reset link (active staff). */
export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const t = await requireTenant({ ownerOnly: true, write: true });
  const id = oid((await ctx.params).id);
  const u = id ? await (await cols()).users.findOne({ _id: id, restaurantId: t.restaurantId, role: "RESTAURANT_STAFF", deletedAt: null }) : null;
  if (!u) throw notFound("Staff member not found");
  const type = u.status === "invited" ? "invite" : "reset";
  const { link, expiresAt } = await issueToken(u._id, type);
  await audit(t.user, `staff.${type}_link`, { restaurantId: t.restaurantId, entityId: u._id });
  return { link, expiresAt, type, phone: u.phone };
});
