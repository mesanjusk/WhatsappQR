import "server-only";
import { ObjectId } from "mongodb";
import { cols } from "./db";
import { HttpError } from "./errors";
import { storeImage } from "./storage";
import type { ImageRef, PhotoLibraryDoc } from "./types";

/**
 * Library key for a dish name or photo file name: "Paneer Tikka", "paneer-tikka.jpg" and "Paneer_Tikka.PNG" all give
 * "paneer-tikka", so photos named after dishes are found for any restaurant's dish of the same name.
 */
export function libraryKey(nameOrFile: string): string {
  return nameOrFile
    .trim()
    .toLowerCase()
    .replace(/\.(jpe?g|png|webp)$/, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const displayName = (s: string) => s.replace(/\.(jpe?g|png|webp)$/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

export interface LibraryPhoto { id: string; key: string; name: string; image: ImageRef }
const toPublic = (d: PhotoLibraryDoc): LibraryPhoto => ({ id: d._id.toHexString(), key: d.key, name: d.name, image: d.image });

export async function searchLibrary(q: string, page = 1, limit = 48) {
  const { photoLibrary } = await cols();
  const needle = q.trim().slice(0, 100);
  const filter = needle ? { $or: [{ name: { $regex: escapeRegex(needle), $options: "i" } }, { key: { $regex: escapeRegex(libraryKey(needle)) } }] } : {};
  const [docs, total] = await Promise.all([
    photoLibrary.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).toArray(),
    photoLibrary.countDocuments(filter),
  ]);
  return { photos: docs.map(toPublic), total, page, limit };
}

/** Library photos for these keys (see libraryKey). */
export async function libraryByKeys(keys: string[]): Promise<Map<string, ImageRef>> {
  const uniq = [...new Set(keys.filter(Boolean))];
  if (!uniq.length) return new Map();
  const { photoLibrary } = await cols();
  const docs = await photoLibrary.find({ key: { $in: uniq } }, { projection: { key: 1, image: 1 } }).toArray();
  return new Map(docs.map((d) => [d.key, d.image]));
}

/** Adds an uploaded photo under the name of its file; a photo with the same name is replaced. */
export async function addUploadedPhoto(fileName: string, data: Buffer, addedBy: ObjectId) {
  const key = libraryKey(fileName);
  if (!key) throw new HttpError(400, "Name the photo after the dish, e.g. paneer-tikka.jpg");
  const image = await storeImage(data, "item", null);
  const { photoLibrary } = await cols();
  const now = new Date();
  await photoLibrary.updateOne(
    { key },
    { $set: { name: displayName(fileName), image, sourceRestaurantId: null, addedBy, updatedAt: now }, $setOnInsert: { key, createdAt: now } },
    { upsert: true },
  );
  return { key };
}

/**
 * Copies a restaurant's dish photos into the library, named after the dishes. The photos themselves are shared,
 * not duplicated. Dishes whose name is already in the library are skipped unless replace is set.
 */
export async function addFromRestaurant(restaurantId: ObjectId, addedBy: ObjectId, replace = false) {
  const c = await cols();
  const items = await c.menuItems.find({ restaurantId, deletedAt: null, "image.url": { $exists: true } }, { projection: { name: 1, image: 1 } }).toArray();
  const now = new Date();
  let added = 0, replaced = 0, skipped = 0;
  const seen = new Set<string>();
  for (const it of items) {
    const key = libraryKey(it.name);
    if (!key || !it.image || seen.has(key)) continue;
    seen.add(key);
    const set = { name: it.name.trim().slice(0, 120), image: it.image, sourceRestaurantId: restaurantId, addedBy, updatedAt: now };
    if (replace) {
      const r = await c.photoLibrary.updateOne({ key }, { $set: set, $setOnInsert: { key, createdAt: now } }, { upsert: true });
      if (r.upsertedCount) added++;
      else replaced++;
    } else {
      const r = await c.photoLibrary.updateOne({ key }, { $setOnInsert: { key, createdAt: now, ...set } }, { upsert: true });
      if (r.upsertedCount) added++;
      else skipped++;
    }
  }
  return { added, replaced, skipped, dishesWithPhotos: items.length };
}

export async function renamePhoto(id: ObjectId, name: string) {
  const key = libraryKey(name);
  if (!key) throw new HttpError(400, "Enter the dish name");
  const { photoLibrary } = await cols();
  const clash = await photoLibrary.findOne({ key, _id: { $ne: id } }, { projection: { _id: 1 } });
  if (clash) throw new HttpError(409, "Another photo already has this dish name. Delete it first.");
  const r = await photoLibrary.updateOne({ _id: id }, { $set: { key, name: name.trim().slice(0, 120), updatedAt: new Date() } });
  if (!r.matchedCount) throw new HttpError(404, "Photo not found");
}

/** Removes a photo from the library. Dishes already using it keep it. */
export async function removePhoto(id: ObjectId) {
  const { photoLibrary } = await cols();
  const r = await photoLibrary.deleteOne({ _id: id });
  if (!r.deletedCount) throw new HttpError(404, "Photo not found");
}
