import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { assertNotLimited, rateLimit, recordFailure } from "@/lib/ratelimit";
import { clientIp, userAgent } from "@/lib/request";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { loginSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";
import { normalizePhone } from "@/lib/phone";

export const POST = route(async (req) => {
  const ip = await clientIp();
  await rateLimit(`login-ip:${ip}`, 30, 15 * 60);
  const { login, password } = await body(req, loginSchema);
  // Restaurant owners/staff sign in with their WhatsApp number; S K Digital admins with email.
  const isEmail = login.includes("@");
  const phone = isEmail ? null : normalizePhone(login);
  if (!isEmail && !phone) throw new HttpError(400, "Enter a valid 10-digit WhatsApp number");
  // Per-account lockout counts failed attempts only, so frequent successful sign-ins never lock anyone out.
  const failKey = `login-fail:${phone ?? login}`;
  await assertNotLimited(failKey, 10, 15 * 60);
  const { users, restaurants } = await cols();
  const user = await users.findOne(isEmail ? { email: login, deletedAt: null } : { phone: phone!, deletedAt: null });
  const ok = await verifyPassword(password, user?.passwordHash);
  if (!user || !ok || !user.passwordHash) {
    await recordFailure(failKey, 15 * 60);
    throw new HttpError(401, isEmail ? "Incorrect email or password" : "Incorrect WhatsApp number or password");
  }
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
