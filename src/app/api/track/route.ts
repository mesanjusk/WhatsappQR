import { NextResponse, type NextRequest } from "next/server";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { cols, oid } from "@/lib/db";
import { hmac } from "@/lib/crypto";
import { deviceOf, isBot } from "@/lib/analytics";
import { istDay } from "@/lib/format";
import { getAuth } from "@/lib/auth/session";
import { rateLimit } from "@/lib/ratelimit";

const schema = z.object({
  slug: z.string().max(60),
  type: z.enum(["visit", "category", "item", "order"]),
  t: z.string().max(30).optional().nullable(),
  s: z.string().max(10).optional().nullable(),
  id: z.string().max(24).optional().nullable(),
});

/**
 * Privacy-friendly analytics beacon. Stores no IP address or personal data:
 * the visitor hash is an HMAC of (day, IP, user agent) that rotates daily,
 * so it only supports an estimated daily-unique count.
 */
export async function POST(req: NextRequest) {
  try {
    const ua = req.headers.get("user-agent") || "";
    if (isBot(ua) || req.headers.get("purpose") === "prefetch" || req.headers.get("sec-purpose")?.includes("prefetch")) return new NextResponse(null, { status: 204 });
    const data = schema.parse(await req.json());
    const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "").trim();
    await rateLimit(`track:${hmac(ip).slice(0, 16)}`, 120, 60);
    // Exclude internal traffic: logged-in users of this restaurant (or super admins) previewing.
    const auth = await getAuth();
    const { restaurants, scanAnalytics, qrCodes } = await cols();
    const r = await restaurants.findOne({ slug: data.slug, deletedAt: null }, { projection: { _id: 1 } });
    if (!r) return new NextResponse(null, { status: 204 });
    if (auth && (auth.user.role === "SUPER_ADMIN" || auth.user.restaurantId?.equals(r._id))) return new NextResponse(null, { status: 204 });

    let tableCode: string | null = null;
    if (data.t) {
      const q = await qrCodes.findOne({ restaurantId: r._id, tableCode: data.t, deletedAt: null }, { projection: { tableCode: 1 } });
      tableCode = q?.tableCode ?? null;
    }
    const day = istDay();
    const refId = data.id ? oid(data.id) : null;
    await scanAnalytics.insertOne({
      _id: new ObjectId(),
      restaurantId: r._id,
      type: data.type,
      source: tableCode ? "table" : data.s === "qr" ? "qr" : "direct",
      tableCode,
      categoryId: data.type === "category" ? refId : null,
      itemId: data.type === "item" ? refId : null,
      device: deviceOf(ua),
      visitorHash: hmac(`${day}|${ip}|${ua}`).slice(0, 24),
      day,
      createdAt: new Date(),
    });
    return new NextResponse(null, { status: 204 });
  } catch {
    return new NextResponse(null, { status: 204 });
  }
}
