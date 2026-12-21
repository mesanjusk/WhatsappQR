import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { consumeToken, findValidToken } from "@/lib/tokens";
import { hashPassword } from "@/lib/auth/password";
import { revokeUserSessions } from "@/lib/auth/session";
import { password } from "@/lib/validators";
import { audit } from "@/lib/audit";

export const POST = route(async (req) => {
  await rateLimit(`reset:${await clientIp()}`, 10, 15 * 60);
  const data = await body(req, z.object({ token: z.string().min(10).max(100), password }));
  const tok = await findValidToken(data.token, "reset");
  if (!tok || !(await consumeToken(tok._id))) throw new HttpError(400, "This reset link is invalid or has expired. Please request a new one.");
  const { users } = await cols();
  const user = await users.findOne({ _id: tok.userId, deletedAt: null });
  if (!user) throw new HttpError(400, "Account not found");
  await users.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(data.password), updatedAt: new Date() } });
  await revokeUserSessions(user._id);
  await audit(user, "auth.password_reset", { restaurantId: user.restaurantId });
  return { ok: true };
});
