import { NextResponse } from "next/server";
import { cols, oid } from "@/lib/db";

/** Serves images stored in MongoDB (fallback when Cloudinary is not configured). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = oid((await ctx.params).id);
  if (!id) return new NextResponse("Not found", { status: 404 });
  const doc = await (await cols()).media.findOne({ _id: id });
  if (!doc) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(doc.data.buffer), {
    headers: {
      "Content-Type": doc.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
