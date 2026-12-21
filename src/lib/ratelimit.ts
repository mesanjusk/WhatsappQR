import "server-only";
import { cols } from "./db";
import { HttpError } from "./errors";

/**
 * Fixed-window rate limiter stored in MongoDB so it works across serverless
 * instances. Throws 429 when the limit is exceeded.
 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  const { rateLimits } = await cols();
  const windowId = Math.floor(Date.now() / (windowSec * 1000));
  const id = `${key}:${windowId}`;
  const res = await rateLimits.findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((windowId + 1) * windowSec * 1000) } },
    { upsert: true, returnDocument: "after" },
  );
  if (res && res.count > limit) {
    throw new HttpError(429, "Too many requests. Please wait a moment and try again.");
  }
}

/** Throws 429 if `key` has already reached `limit` in the current window (does not count this call). */
export async function assertNotLimited(key: string, limit: number, windowSec: number) {
  const { rateLimits } = await cols();
  const windowId = Math.floor(Date.now() / (windowSec * 1000));
  const doc = await rateLimits.findOne({ _id: `${key}:${windowId}` });
  if (doc && doc.count >= limit) throw new HttpError(429, "Too many failed attempts. Please wait 15 minutes and try again.");
}

/** Records one failed attempt for `key` (see assertNotLimited). */
export async function recordFailure(key: string, windowSec: number) {
  const { rateLimits } = await cols();
  const windowId = Math.floor(Date.now() / (windowSec * 1000));
  await rateLimits.updateOne(
    { _id: `${key}:${windowId}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((windowId + 1) * windowSec * 1000) } },
    { upsert: true },
  );
}
