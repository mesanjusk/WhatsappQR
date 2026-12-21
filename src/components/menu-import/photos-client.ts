"use client";

import { api } from "@/lib/client-api";
import { PHOTO_FILE_RE, photoKey } from "@/lib/menu-import/fields";

export interface PhotoSummary { total: number; done: number; failed: number; links: number; files: string[] }

export const PHOTO_ACCEPT = ".jpg,.jpeg,.png,.webp";
const MAX_PHOTO_INPUT = 25 * 1024 * 1024;
const MAX_PHOTOS = 2000;

export const isPhotoFile = (f: File) => PHOTO_FILE_RE.test(f.name);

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
