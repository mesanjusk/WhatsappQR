import "server-only";
import { cookies } from "next/headers";
import { ObjectId } from "mongodb";
import { cols } from "../db";
import { randomToken, sha256 } from "../crypto";
import type { UserDoc } from "../types";

export const SESSION_COOKIE = "skqr_session";
const SESSION_DAYS = 14;

export async function createSession(user: UserDoc, userAgent?: string) {
  const { sessions } = await cols();
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await sessions.insertOne({
    _id: new ObjectId(),
    tokenHash: sha256(token),
    userId: user._id,
    sessionVersion: user.sessionVersion,
    actingRestaurantId: null,
    expiresAt,
    createdAt: new Date(),
    userAgent: userAgent?.slice(0, 200),
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const { sessions } = await cols();
    await sessions.deleteOne({ tokenHash: sha256(token) });
  }
  jar.delete(SESSION_COOKIE);
}

export interface AuthContext {
  user: UserDoc;
  sessionId: ObjectId;
  actingRestaurantId: ObjectId | null;
}

/** Reads and validates the session cookie. Returns null when not authenticated. */
export async function getAuth(): Promise<AuthContext | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const { sessions, users } = await cols();
  const session = await sessions.findOne({ tokenHash: sha256(token) });
  if (!session || session.expiresAt < new Date()) return null;
  const user = await users.findOne({ _id: session.userId, deletedAt: null });
  if (!user || user.status !== "active" || user.sessionVersion !== session.sessionVersion) return null;
  return { user, sessionId: session._id, actingRestaurantId: session.actingRestaurantId ?? null };
}

export async function setActingRestaurant(sessionId: ObjectId, restaurantId: ObjectId | null) {
  const { sessions } = await cols();
  await sessions.updateOne({ _id: sessionId }, { $set: { actingRestaurantId: restaurantId } });
}

/** Invalidates every session of a user (password change, disable, role change). */
export async function revokeUserSessions(userId: ObjectId) {
  const { users, sessions } = await cols();
  await users.updateOne({ _id: userId }, { $inc: { sessionVersion: 1 } });
  await sessions.deleteMany({ userId });
}
