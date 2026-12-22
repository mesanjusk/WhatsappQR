import "server-only";
import { Binary, ObjectId } from "mongodb";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { cols } from "./db";
import { env } from "./env";
import { badRequest } from "./errors";
import type { ImageRef } from "./types";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function sniffImage(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

export type UploadKind = "logo" | "cover" | "category" | "item";
// Menus are opened on phones: dish photos show at most ~400 px wide (×2 for sharp screens), so 800 px is plenty.
const MAX_DIM: Record<UploadKind, number> = { logo: 400, cover: 1400, category: 600, item: 800 };

/**
 * Validates by magic bytes (not the client-supplied type), re-encodes with
 * sharp (strips metadata and any embedded payloads), then stores the result
 * in Cloudinary, or MongoDB when Cloudinary is not configured.
 */
export async function storeImage(input: Buffer, kind: UploadKind, restaurantId: ObjectId | null): Promise<ImageRef> {
  if (input.length > MAX_UPLOAD_BYTES) throw badRequest("Image must be 5 MB or smaller");
  if (!sniffImage(input)) throw badRequest("Only JPG, PNG or WebP images are allowed");
  let processed: Buffer;
  try {
    const dim = MAX_DIM[kind];
    const pipeline = sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: dim, height: dim, fit: "inside", withoutEnlargement: true });
    processed = kind === "logo" ? await pipeline.png({ compressionLevel: 9 }).toBuffer() : await pipeline.webp({ quality: 72, effort: 5 }).toBuffer();
  } catch {
    throw badRequest("The image could not be processed. Please try another file.");
  }
  const contentType = kind === "logo" ? "image/png" : "image/webp";

  const cld = env.cloudinary;
  if (cld) {
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `${cld.folder}/${restaurantId ? restaurantId.toHexString() : "platform"}/${kind}`;
    const toSign = `folder=${folder}&timestamp=${timestamp}${cld.apiSecret}`;
    const signature = createHash("sha1").update(toSign).digest("hex");
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(processed)], { type: contentType }));
    form.append("api_key", cld.apiKey);
    form.append("timestamp", String(timestamp));
    form.append("folder", folder);
    form.append("signature", signature);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cld.cloudName}/image/upload`, { method: "POST", body: form });
    if (!res.ok) {
      console.error("[storage] cloudinary upload failed", res.status, await res.text().catch(() => ""));
      throw badRequest("Image upload failed. Please try again.");
    }
    const json = (await res.json()) as { secure_url: string; public_id: string };
    return { url: json.secure_url, publicId: json.public_id, provider: "cloudinary" };
  }

  const { media } = await cols();
  const _id = new ObjectId();
  await media.insertOne({ _id, restaurantId, contentType, data: new Binary(processed), size: processed.length, createdAt: new Date() });
  return { url: `/api/media/${_id.toHexString()}`, provider: "mongo" };
}

export async function fetchImageBytes(ref: ImageRef | null | undefined): Promise<Buffer | null> {
  if (!ref?.url) return null;
  try {
    if (ref.provider === "mongo" || ref.url.startsWith("/api/media/")) {
      const id = ref.url.split("/").pop();
      if (!id || !ObjectId.isValid(id)) return null;
      const { media } = await cols();
      const doc = await media.findOne({ _id: new ObjectId(id) });
      return doc ? Buffer.from(doc.data.buffer) : null;
    }
    if (ref.url.startsWith("https://res.cloudinary.com/")) {
      const res = await fetch(ref.url.replace("/upload/", "/upload/f_png,w_600,c_limit/"));
      if (!res.ok) return null;
      return Buffer.from(await res.arrayBuffer());
    }
  } catch (e) {
    console.error("[storage] fetchImageBytes failed", e);
  }
  return null;
}
