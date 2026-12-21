import { z } from "zod";
import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/errors";
import { safeEqual } from "@/lib/crypto";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/request";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { email, password } from "@/lib/validators";
import { audit } from "@/lib/audit";

/**
 * One-time super admin bootstrap. Works only when SETUP_TOKEN is configured
 * AND no super admin exists yet. Remove SETUP_TOKEN after use.
 */
export const GET = route(async () => {
  const { users } = await cols();
  const hasAdmin = (await users.countDocuments({ role: "SUPER_ADMIN" }, { limit: 1 })) > 0;
  const tokenOk = env.setupToken.length >= 16;
  // Tells the person deploying why /setup is hidden. Reveals no secret values.
  const reason = hasAdmin ? "A super admin already exists. Sign in at /login." : !env.setupToken ? "SETUP_TOKEN is not set in this deployment's environment." : !tokenOk ? "SETUP_TOKEN must be at least 16 characters." : "Ready. Open /setup.";
  return { available: !hasAdmin && tokenOk, reason, database: env.mongoDb };
});

export const POST = route(async (req) => {
  await rateLimit(`setup:${await clientIp()}`, 5, 15 * 60);
  const data = await body(req, z.object({ setupToken: z.string().min(1).max(200), name: z.string().trim().min(2).max(100), email, password }));
  if (!env.setupToken || env.setupToken.length < 16) throw new HttpError(403, "Setup is disabled. Set a SETUP_TOKEN (16+ characters) on the server.");
  if (!safeEqual(data.setupToken, env.setupToken)) throw new HttpError(403, "Invalid setup token");
  const { users } = await cols();
  if ((await users.countDocuments({ role: "SUPER_ADMIN" }, { limit: 1 })) > 0) throw new HttpError(409, "A super admin already exists. Setup is closed.");
  const now = new Date();
  const user = {
    _id: new ObjectId(), email: data.email, phone: "", name: data.name, passwordHash: await hashPassword(data.password), role: "SUPER_ADMIN" as const,
    restaurantId: null, permissions: [], status: "active" as const, sessionVersion: 1, createdAt: now, updatedAt: now, deletedAt: null,
  };
  await users.insertOne(user);
  await createSession(user);
  await audit(user, "auth.super_admin_bootstrap");
  return { ok: true, redirect: "/admin" };
});
