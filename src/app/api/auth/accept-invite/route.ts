import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { consumeToken, findValidToken } from "@/lib/tokens";
import { hashPassword } from "@/lib/auth/password";
import { createSession, revokeUserSessions } from "@/lib/auth/session";
import { password } from "@/lib/validators";
import { audit } from "@/lib/audit";

export const GET = route(async (req) => {
  const token = req.nextUrl.searchParams.get("token") || "";
  const tok = await findValidToken(token, "invite");
  if (!tok) throw new HttpError(400, "This invitation link is invalid or has expired");
  const { users, restaurants } = await cols();
  const user = await users.findOne({ _id: tok.userId });
  const r = user?.restaurantId ? await restaurants.findOne({ _id: user.restaurantId }, { projection: { name: 1 } }) : null;
  return { phone: user?.phone, email: user?.email, name: user?.name, restaurant: r?.name ?? null, role: user?.role };
});

export const POST = route(async (req) => {
  await rateLimit(`invite:${await clientIp()}`, 10, 15 * 60);
  const data = await body(req, z.object({ token: z.string().min(10).max(100), password, name: z.string().trim().min(2).max(100).optional() }));
  const tok = await findValidToken(data.token, "invite");
  if (!tok || !(await consumeToken(tok._id))) throw new HttpError(400, "This invitation link is invalid or has expired");
  const { users } = await cols();
  const user = await users.findOne({ _id: tok.userId, deletedAt: null });
  if (!user || user.status === "disabled") throw new HttpError(400, "This account is not available");
  await users.updateOne(
    { _id: user._id },
    { $set: { passwordHash: await hashPassword(data.password), status: "active", ...(data.name ? { name: data.name } : {}), updatedAt: new Date() } },
  );
  await revokeUserSessions(user._id);
  const fresh = (await users.findOne({ _id: user._id }))!;
  await createSession(fresh);
  await audit(fresh, "auth.invite_accepted", { restaurantId: fresh.restaurantId });
  return { ok: true, redirect: fresh.role === "SUPER_ADMIN" ? "/admin" : "/dashboard" };
});
