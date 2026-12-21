import sharp, { type Sharp } from "sharp";
import jsQR from "jsqr";

async function attempt(img: Sharp) {
  const { data, info } = await img.toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height, { inversionAttempts: "dontInvert" })?.data ?? null;
}

/**
 * Decodes a rendered QR image the way a phone camera would see it: at a
 * camera-like resolution and, failing that, at full resolution / binarised.
 */
export async function decodeQrPng(png: Buffer): Promise<string | null> {
  const meta = await sharp(png).metadata();
  const w = meta.width ?? 1000;
  const tries = [
    () => sharp(png).resize(Math.min(w, 1000)),
    () => sharp(png).resize(Math.min(w, 640)),
    () => sharp(png),
    () => sharp(png).threshold(140),
  ];
  for (const t of tries) {
    const r = await attempt(t()).catch(() => null);
    if (r) return r;
  }
  return null;
}
