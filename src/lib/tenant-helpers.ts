import "server-only";
import type { Collection, Document, ObjectId } from "mongodb";
import { oid } from "./db";
import { notFound } from "./errors";

/**
 * Loads a document by id *scoped to the tenant*. A record belonging to
 * another restaurant is indistinguishable from a missing one (404).
 */
export async function findOwned<T extends Document & { _id: ObjectId; restaurantId: ObjectId }>(
  col: Collection<T>,
  rawId: string,
  restaurantId: ObjectId,
  label = "Record",
): Promise<T> {
  const id = oid(rawId);
  if (!id) throw notFound(`${label} not found`);
  const doc = await col.findOne({ _id: id, restaurantId, deletedAt: null } as never);
  if (!doc) throw notFound(`${label} not found`);
  return doc as T;
}

export async function reorder<T extends Document & { _id: ObjectId; restaurantId: ObjectId }>(col: Collection<T>, ids: string[], restaurantId: ObjectId) {
  const ops = ids
    .map((id, i) => ({ id: oid(id), i }))
    .filter((x) => x.id)
    .map(({ id, i }) => ({ updateOne: { filter: { _id: id, restaurantId } as never, update: { $set: { sortOrder: i, updatedAt: new Date() } } as never } }));
  if (ops.length) await col.bulkWrite(ops as never);
}

export async function nextSortOrder<T extends Document>(col: Collection<T>, filter: Record<string, unknown>) {
  const last = await col.find(filter as never).sort({ sortOrder: -1 } as never).limit(1).toArray();
  return ((last[0] as unknown as { sortOrder?: number })?.sortOrder ?? -1) + 1;
}
