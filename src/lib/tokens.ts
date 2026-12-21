import "server-only";
import { ObjectId } from "mongodb";
import { cols } from "./db";
import { randomToken, sha256 } from "./crypto";
import { env } from "./env";

const TTL = { invite: 7 * 24 * 3600e3, reset: 60 * 60e3 };

/** Creates a single-use token (only its hash is stored) and returns the full link. */
export async function issueToken(userId: ObjectId, type: "invite" | "reset") {
  const { tokens } = await cols();
  await tokens.deleteMany({ userId, type, usedAt: null });
  const token = randomToken(32);
  await tokens.insertOne({
    _id: new ObjectId(),
    tokenHash: sha256(token),
    type,
    userId,
    expiresAt: new Date(Date.now() + TTL[type]),
    usedAt: null,
    createdAt: new Date(),
  });
  const path = type === "invite" ? "/accept-invite" : "/reset-password";
  return { token, link: `${env.appUrl}${path}?token=${encodeURIComponent(token)}`, expiresAt: new Date(Date.now() + TTL[type]) };
}

export async function findValidToken(token: string, type: "invite" | "reset") {
  if (!token || token.length > 100) return null;
  const { tokens } = await cols();
  const doc = await tokens.findOne({ tokenHash: sha256(token), type, usedAt: null });
  if (!doc || doc.expiresAt < new Date()) return null;
  return doc;
}

export async function consumeToken(id: ObjectId) {
  const { tokens } = await cols();
  const r = await tokens.updateOne({ _id: id, usedAt: null }, { $set: { usedAt: new Date() } });
  return r.modifiedCount === 1;
}
