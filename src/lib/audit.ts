import "server-only";
import { ObjectId } from "mongodb";
import { cols } from "./db";
import { clientIp } from "./request";
import type { UserDoc } from "./types";

export async function audit(
  actor: UserDoc | null,
  action: string,
  opts: { restaurantId?: ObjectId | null; entity?: string; entityId?: string | ObjectId | null; meta?: Record<string, unknown> } = {},
) {
  try {
    const { auditLogs } = await cols();
    await auditLogs.insertOne({
      _id: new ObjectId(),
      actorId: actor?._id ?? null,
      actorRole: actor?.role ?? "SYSTEM",
      restaurantId: opts.restaurantId ?? null,
      action,
      entity: opts.entity ?? action.split(".")[0],
      entityId: opts.entityId ? String(opts.entityId) : null,
      meta: opts.meta ?? {},
      ip: await clientIp().catch(() => null),
      createdAt: new Date(),
    });
  } catch (e) {
    console.error("[audit] failed", e);
  }
}
