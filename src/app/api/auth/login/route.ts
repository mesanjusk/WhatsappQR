import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp, userAgent } from "@/lib/request";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";

export const POST = route(async (req) => {
  const ip = await clientIp();
  await rateLimit(`login-ip:${ip}`, 30, 15 * 60);
  const { email, password } = await body(req, loginSchema);
  await rateLimit(`login-email:${email}`, 10, 15 * 60);
  const { users, restaurants } = await cols();
  const user = await users.findOne({ email, deletedAt: null });
  const ok = await verifyPassword(password, user?.passwordHash);
  if (!user || !ok || !user.passwordHash) throw new HttpError(401, "Incorrect email or password");
  if (user.status === "disabled") throw new HttpError(403, "This account has been disabled. Please contact S K Digital.");
  if (user.status !== "active") throw new HttpError(403, "Please accept your invitation first");
  if (user.restaurantId) {
    const r = await restaurants.findOne({ _id: user.restaurantId, deletedAt: null }, { projection: { status: 1 } });
    if (!r || r.status === "archived") throw new HttpError(403, "This restaurant account is no longer active");
  }
  await createSession(user, await userAgent());
  await users.updateOne({ _id: user._id }, { $set: { lastLoginAt: new Date() } });
  await audit(user, "auth.login", { restaurantId: user.restaurantId });
  return { ok: true, redirect: user.role === "SUPER_ADMIN" ? "/admin" : "/dashboard" };
});

export const dynamic = "force-dynamic";
