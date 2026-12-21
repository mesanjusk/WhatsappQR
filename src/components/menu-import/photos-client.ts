"use client";

import { unzip, type UnzipFileInfo } from "fflate";
import { api } from "@/lib/client-api";
import { PHOTO_FILE_RE, photoKey } from "@/lib/menu-import/fields";

export interface PhotoSummary { total: number; done: number; failed: number; links: number; files: string[] }

export const PHOTO_ACCEPT = ".jpg,.jpeg,.png,.webp,.zip";
const MAX_PHOTO_INPUT = 25 * 1024 * 1024;
const MAX_PHOTOS = 2000;

export const isPhotoFile = (f: File) => PHOTO_FILE_RE.test(f.name);
export const isZipFile = (f: File) => /\.zip$/i.test(f.name);

const MAX_ZIP = 1024 * 1024 * 1024;
const MAX_ZIP_TOTAL = 1536 * 1024 * 1024;
const PHOTO_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

/**
 * Opens zip files of photos in the browser and returns the photos inside as files (folders inside the zip are
 * ignored, only the file name counts). Other files are returned unchanged. Throws a readable message for a zip
 * that is too large, damaged, or holds no photos.
 */
export async function expandZips(files: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    if (!isZipFile(f)) {
      out.push(f);
      continue;
    }
    if (f.size > MAX_ZIP) throw new Error(`${f.name} is larger than 1 GB. Split the photos into smaller zip files.`);
    let total = 0;
    let tooBig = "";
    const keep = (info: UnzipFileInfo) => {
      const base = info.name.split("/").pop() ?? "";
      if (info.name.startsWith("__MACOSX/") || base.startsWith(".") || !PHOTO_FILE_RE.test(base)) return false;
      if (info.originalSize > MAX_PHOTO_INPUT) {
        tooBig ||= `${base} (inside ${f.name}) is larger than 25 MB.`;
        return false;
      }
      total += info.originalSize;
      return total <= MAX_ZIP_TOTAL;
    };
    const data = new Uint8Array(await f.arrayBuffer());
    const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
      unzip(data, { filter: keep }, (err, res) => (err ? reject(new Error(`${f.name} could not be opened. Make sure it is a .zip file.`)) : resolve(res)));
    });
    if (tooBig) throw new Error(tooBig);
    if (total > MAX_ZIP_TOTAL) throw new Error(`The photos in ${f.name} are larger than 1.5 GB in total. Split them into smaller zip files.`);
    const names = Object.keys(entries);
    if (!names.length) throw new Error(`${f.name} has no JPG, PNG or WebP photos inside.`);
    for (const name of names) {
      const base = name.split("/").pop()!;
      const type = PHOTO_TYPES[base.split(".").pop()!.toLowerCase()];
      out.push(new File([entries[name] as BlobPart], base, { type }));
    }
  }
  return out;
}

/** Checks chosen photo files; returns a message for the first problem, or null. */
export function checkPhotos(files: File[]): string | null {
  if (files.length > MAX_PHOTOS) return `Choose at most ${MAX_PHOTOS} photos at a time.`;
  for (const f of files) {
    if (!isPhotoFile(f)) return `${f.name}: photos must be JPG, PNG or WebP files.`;
    if (f.size > MAX_PHOTO_INPUT) return `${f.name} is larger than 25 MB.`;
  }
  return null;
}

export function addPhotos(map: Map<string, File>, files: File[]) {
  const next = new Map(map);
  for (const f of files) next.set(photoKey(f.name), f);
  return next;
}

/**
 * Phone photos are often 5–10 MB, more than one upload may carry, so they are scaled down in the browser first
 * (longest side 1600 px, JPEG). The server re-encodes them again in any case.
 */
export async function shrinkPhoto(f: File): Promise<Blob> {
  if (f.size <= 1.5 * 1024 * 1024 || typeof createImageBitmap === "undefined") return f;
  try {
    const bmp = await createImageBitmap(f);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < f.size ? blob : f;
  } catch {
    return f;
  }
}

/**
 * Saves an import's photos: uploads the chosen files named in the import, marks the missing ones, then downloads
 * linked photos a few at a time until none are left. Calls onProgress after every step.
 */
export async function runPhotos(
  historyItemBase: string,
  start: PhotoSummary,
  files: Map<string, File>,
  onProgress: (s: PhotoSummary) => void,
): Promise<PhotoSummary> {
  let s = start;
  const missing: string[] = [];
  for (const name of start.files) {
    const f = files.get(photoKey(name));
    if (!f) {
      missing.push(name);
      continue;
    }
    const form = new FormData();
    form.append("name", name);
    const blob = await shrinkPhoto(f);
    form.append("file", blob, f.name);
    try {
      s = await api<PhotoSummary>(`${historyItemBase}/photos`, { form });
    } catch {
      // The server marks the photo as failed; carry on with the rest.
      s = { ...s, files: s.files.filter((x) => x !== name) };
    }
    onProgress(s);
  }
  if (missing.length) {
    s = await api<PhotoSummary>(`${historyItemBase}/photos`, { body: { action: "skip", names: missing } });
    onProgress(s);
  }
  let stuck = 0;
  while (s.links > 0 && stuck < 3) {
    const before = s.done + s.failed;
    try {
      s = await api<PhotoSummary>(`${historyItemBase}/photos`, { body: { action: "links" } });
    } catch {
      stuck++;
      continue;
    }
    stuck = s.done + s.failed > before ? 0 : stuck + 1;
    onProgress(s);
  }
  return s;
}
