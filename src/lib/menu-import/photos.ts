import "server-only";
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";
import type { ObjectId } from "mongodb";
import { cols } from "../db";
import { HttpError } from "../errors";
import { MAX_UPLOAD_BYTES, storeImage } from "../storage";
import type { TenantContext } from "../auth/guards";
import type { ImportPhoto, MenuImportDoc } from "../types";
import { photoKey } from "./fields";
import { photoSummary } from "./engine";
import { libraryByKeys, libraryKey } from "../photo-library";

const FETCH_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 4;
/** A claim older than this is treated as abandoned (the request that held it timed out). */
const CLAIM_MS = 3 * 60_000;
export const PHOTO_BATCH = 4;

// ---------- safe download ----------

/** True for loopback, private, link-local, carrier-grade NAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return true;
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(x) || x.startsWith("64:ff9b:") || x.startsWith("2001:db8");
  }
  return true;
}

/** Turns a Google Drive share link into its direct-download form. */
export function directPhotoUrl(raw: string): string {
  const u = new URL(raw);
  if (u.hostname === "drive.google.com") {
    const id = u.pathname.match(/\/file\/d\/([\w-]{10,})/)?.[1] ?? u.searchParams.get("id");
    if (id) return `https://drive.google.com/uc?export=download&id=${id}`;
  }
  if (u.hostname === "www.dropbox.com" || u.hostname === "dropbox.com") {
    u.searchParams.set("dl", "1");
    return u.toString();
  }
  return raw;
}

/** Resolves DNS for the connection and refuses non-public addresses, so the check and the connection use the same address. */
function safeLookup(hostname: string, options: object, cb: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void) {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return cb(err, []);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => isPrivateAddress(a.address));
    if (!list.length || bad) return cb(Object.assign(new Error("This link points to a private network address"), { code: "EPRIVATE" }), []);
    if ((options as { all?: boolean }).all) return cb(null, list);
    cb(null, list[0].address, list[0].family);
  });
}

function getOnce(url: URL): Promise<{ status: number; location?: string; body?: Buffer }> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== "https:") return reject(new Error("Only https:// links can be used"));
    if (url.port && url.port !== "443") return reject(new Error("Only standard https links can be used"));
    if (isIP(url.hostname.replace(/^\[|\]$/g, "")) && isPrivateAddress(url.hostname.replace(/^\[|\]$/g, ""))) return reject(new Error("This link points to a private network address"));
    const req = request(url, {
      method: "GET",
      lookup: safeLookup as never,
      timeout: FETCH_TIMEOUT_MS,
      headers: { "User-Agent": "SKQRMenu-PhotoImport/1.0", Accept: "image/jpeg,image/png,image/webp,image/*;q=0.8" },
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        return resolve({ status, location: res.headers.location });
      }
      if (status !== 200) {
        res.resume();
        return reject(new Error(status === 403 || status === 401 ? "The photo is not shared publicly" : `The link answered with error ${status}`));
      }
      const declared = Number(res.headers["content-length"] || 0);
      if (declared > MAX_UPLOAD_BYTES) {
        res.destroy();
        return reject(new Error("The photo is larger than 5 MB"));
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > MAX_UPLOAD_BYTES) {
          res.destroy();
          reject(new Error("The photo is larger than 5 MB"));
        } else chunks.push(c);
      });
      res.on("end", () => resolve({ status, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("The link took too long to answer")));
    req.on("error", reject);
    req.end();
  });
}

/** Downloads a photo from a public https link, following a few redirects (each one checked again). */
export async function downloadPhoto(raw: string): Promise<Buffer> {
  let url = new URL(directPhotoUrl(raw));
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const r = await getOnce(url);
    if (r.body) return r.body;
    url = new URL(r.location!, url);
  }
  throw new Error("The link redirects too many times");
}

// ---------- saving photos to the imported dishes ----------

async function loadImport(t: TenantContext, id: ObjectId) {
  const c = await cols();
  const d = await c.menuImports.findOne({ _id: id, restaurantId: t.restaurantId });
  if (!d) throw new HttpError(404, "Import not found");
  if (d.status === "undone") throw new HttpError(409, "This import was undone");
  if (d.status === "running") throw new HttpError(409, "This import is still running");
  return d;
}

/** Puts the stored photo on the dish, unless the dish was deleted since. Does not change updatedAt, so Undo still sees it as part of the import. */
async function attach(t: TenantContext, itemId: ObjectId, image: { url: string; provider: "cloudinary" | "mongo"; publicId?: string }) {
  const c = await cols();
  const r = await c.menuItems.updateOne({ _id: itemId, restaurantId: t.restaurantId, deletedAt: null }, { $set: { image } });
  return r.matchedCount > 0;
}

async function mark(importId: ObjectId, index: number, set: Partial<ImportPhoto>) {
  const c = await cols();
  const fields = Object.fromEntries(Object.entries(set).map(([k, v]) => [`photos.${index}.${k}`, v]));
  await c.menuImports.updateOne({ _id: importId }, { $set: fields });
}

const friendly = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return "The website in the link could not be found";
  if (/ECONNREFUSED|ECONNRESET|socket hang up/.test(m)) return "The website in the link did not answer";
  if (/Invalid URL/.test(m)) return "The link is not valid";
  return m.slice(0, 200);
};

/** Downloads the next few photos that come from links. Call again until nothing is left. */
export async function processLinkPhotos(t: TenantContext, importId: ObjectId) {
  const c = await cols();
  const d = await loadImport(t, importId);
  const photos = d.photos ?? [];
  const now = Date.now();
  const todo = photos
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => p.source === "url" && (p.status === "pending" || (p.status === "working" && now - (p.claimedAt?.getTime() ?? 0) > CLAIM_MS)))
    .slice(0, PHOTO_BATCH);
  const claimed: typeof todo = [];
  for (const x of todo) {
    // Claim each photo atomically so two open tabs never download the same one twice.
    const r = await c.menuImports.updateOne(
      { _id: importId, [`photos.${x.i}.status`]: x.p.status, [`photos.${x.i}.itemId`]: x.p.itemId },
      { $set: { [`photos.${x.i}.status`]: "working", [`photos.${x.i}.claimedAt`]: new Date() } },
    );
    if (r.modifiedCount) claimed.push(x);
  }
  // Several downloads of the same link are fetched once.
  const cache = new Map<string, Promise<Awaited<ReturnType<typeof storeImage>>>>();
  await Promise.all(claimed.map(async ({ p, i }) => {
    try {
      let stored = cache.get(p.ref);
      if (!stored) {
        stored = downloadPhoto(p.ref).then((buf) => storeImage(buf, "item", t.restaurantId));
        cache.set(p.ref, stored);
      }
      const ok = await attach(t, p.itemId, await stored);
      await mark(importId, i, ok ? { status: "done" } : { status: "failed", error: "The dish was deleted" });
    } catch (e) {
      await mark(importId, i, { status: "failed", error: friendly(e) });
    }
  }));
  return summary(importId);
}

/** Saves an uploaded photo file to every dish of this import whose Image cell named that file. */
export async function attachFilePhoto(t: TenantContext, importId: ObjectId, fileName: string, data: Buffer) {
  const d = await loadImport(t, importId);
  const key = photoKey(fileName);
  const targets = (d.photos ?? []).map((p, i) => ({ p, i })).filter(({ p }) => p.source === "file" && p.status !== "done" && photoKey(p.ref) === key);
  if (!targets.length) throw new HttpError(404, `No dish in this import uses the photo ${fileName}`);
  let image;
  try {
    image = await storeImage(data, "item", t.restaurantId);
  } catch (e) {
    for (const { i } of targets) await mark(importId, i, { status: "failed", error: e instanceof Error ? e.message : "The photo could not be saved" });
    throw e;
  }
  for (const { p, i } of targets) {
    const ok = await attach(t, p.itemId, image);
    await mark(importId, i, ok ? { status: "done" } : { status: "failed", error: "The dish was deleted" });
  }
  return summary(importId);
}

/**
 * File photos the person did not choose: the shared photo library's photo of the same name is used when there is
 * one (unless the import said not to); the rest are marked as failed, so the import is not left waiting for them.
 */
export async function skipMissingFiles(t: TenantContext, importId: ObjectId, names: string[]) {
  const d = await loadImport(t, importId);
  const keys = new Set(names.map(photoKey));
  const list = d.photos ?? [];
  const lib = d.useLibrary === false ? new Map() : await libraryByKeys(list.filter((p) => p.source === "file").map((p) => libraryKey(p.ref)));
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.source !== "file" || p.status !== "pending" || !keys.has(photoKey(p.ref))) continue;
    const img = lib.get(libraryKey(p.ref));
    if (img) {
      const ok = await attach(t, p.itemId, img);
      await mark(importId, i, ok ? { status: "done" } : { status: "failed", error: "The dish was deleted" });
    } else await mark(importId, i, { status: "failed", error: "The photo file was not chosen" });
  }
  return summary(importId);
}

async function summary(importId: ObjectId) {
  const c = await cols();
  const d = (await c.menuImports.findOne({ _id: importId }, { projection: { photos: 1 } })) as Pick<MenuImportDoc, "photos"> | null;
  return photoSummary(d?.photos ?? []);
}
