import { route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { badRequest, notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { issueToken } from "@/lib/tokens";
import { sendMail } from "@/lib/mail";
import { audit } from "@/lib/audit";

/** Issues a secure, single-use reset (or invitation) link for a restaurant user. */
export const POST = route<{ params: Promise<{ userId: string }> }>(async (_req, ctx) => {
  const { user } = await requireSuperAdmin();
  const id = oid((await ctx.params).userId);
  const { users } = await cols();
  const target = id ? await users.findOne({ _id: id, deletedAt: null }) : null;
  if (!target) throw notFound("User not found");
  if (target.status === "disabled") throw badRequest("Enable the account first");
  const type = target.status === "invited" ? "invite" : "reset";
  const { link, expiresAt } = await issueToken(target._id, type);
  const emailed = await sendMail(target.email, type === "invite" ? "Your SK QR Menu invitation" : "Reset your SK QR Menu password", `Hello ${target.name},\n\nUse this secure link: ${link}\n\n— S K Digital`);
  await audit(user, type === "invite" ? "user.reinvite" : "user.reset_link", { restaurantId: target.restaurantId, entityId: target._id });
  return { link, emailed, expiresAt, type, phone: target.phone };
});
