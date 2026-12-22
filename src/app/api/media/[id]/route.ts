import { NextResponse } from "next/server";
import sharp from "sharp";
import { cols, oid } from "@/lib/db";
import { MEDIA_WIDTHS } from "@/lib/format";

const CACHE = "public, max-age=31536000, s-maxage=31536000, immutable";

/**
 * Serves images stored in MongoDB (fallback when Cloudinary is not configured). ?w= (one of MEDIA_WIDTHS) returns a
 * smaller copy for phones; responses never change for a given URL, so browsers and the CDN cache them for good.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = oid((await ctx.params).id);
  if (!id) return new NextResponse("Not found", { status: 404 });
  const doc = await (await cols()).media.findOne({ _id: id });
  if (!doc) return new NextResponse("Not found", { status: 404 });
  let body: Uint8Array = new Uint8Array(doc.data.buffer);
  let type = doc.contentType;
  const w = Number(new URL(req.url).searchParams.get("w"));
  if ((MEDIA_WIDTHS as readonly number[]).includes(w)) {
    try {
      const img = sharp(Buffer.from(body)).resize({ width: w, height: w * 2, fit: "inside", withoutEnlargement: true });
      const out = type === "image/png" ? await img.png({ compressionLevel: 9 }).toBuffer() : await img.webp({ quality: 70, effort: 4 }).toBuffer();
      if (out.length < body.length) {
        body = new Uint8Array(out);
        if (type !== "image/png") type = "image/webp";
      }
    } catch {
      // Serve the original if it can't be resized.
    }
  }
  return new NextResponse(body as BodyInit, {
    headers: {
      "Content-Type": type,
      "Cache-Control": CACHE,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
