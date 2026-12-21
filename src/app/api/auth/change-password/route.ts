import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { requireUser } from "@/lib/auth/guards";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, revokeUserSessions } from "@/lib/auth/session";
import { password } from "@/lib/validators";
import { audit } from "@/lib/audit";

export const POST = route(async (req) => {
  const { user } = await requireUser();
  const data = await body(req, z.object({ currentPassword: z.string().min(1).max(128), newPassword: password }));
  if (!(await verifyPassword(data.currentPassword, user.passwordHash))) throw new HttpError(400, "Current password is incorrect");
  const { users } = await cols();
  await users.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(data.newPassword), updatedAt: new Date() } });
  await revokeUserSessions(user._id);
  await createSession((await users.findOne({ _id: user._id }))!);
  await audit(user, "auth.password_changed", { restaurantId: user.restaurantId });
  return { ok: true };
});
