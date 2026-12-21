"use client";

import { MAX_IMPORT_FILE_BYTES, MAX_IMPORT_FILES } from "@/lib/menu-import/fields";

export const ACCEPT = ".xlsx,.xls,.csv,.json";
const EXT = /\.(xlsx|xls|csv|json)$/i;

/** Browser-side checks before anything is uploaded (the server checks everything again). */
export function checkFiles(files: File[]): string | null {
  if (!files.length) return "Choose a file to import.";
  if (files.length > MAX_IMPORT_FILES) return `Choose at most ${MAX_IMPORT_FILES} files.`;
  for (const f of files) {
    if (!EXT.test(f.name)) return `${f.name}: only Excel (.xlsx, .xls), CSV or JSON files can be imported.`;
    if (f.size === 0) return `${f.name} is empty.`;
    if (f.size > MAX_IMPORT_FILE_BYTES) return `${f.name} is larger than 10 MB.`;
  }
  if (files.length > 1 && !files.every((f) => /\.json$/i.test(f.name))) return "Several files can be uploaded together only when they are all JSON (for example categories.json and menuItems.json).";
  return null;
}

/**
 * Hosting limits a single request to about 4.5 MB, so larger files are gzip-compressed in the
 * browser first. The server decompresses them with a 10 MB cap.
 */
export async function packFile(f: File): Promise<File> {
  if (f.size < 512 * 1024 || typeof CompressionStream === "undefined") return f;
  try {
    const stream = f.stream().pipeThrough(new CompressionStream("gzip"));
    const blob = await new Response(stream).blob();
    return blob.size < f.size ? new File([blob], `${f.name}.gz`, { type: "application/gzip" }) : f;
  } catch {
    return f;
  }
}

export function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob(["\ufeff", text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2, 12)}`;
}
