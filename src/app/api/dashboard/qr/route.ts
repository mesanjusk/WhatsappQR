import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { badRequest } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { tableQrSchema } from "@/lib/validators";
import { qrUrl } from "@/lib/qr-service";
import { tableCodeFrom } from "@/lib/slug";
import { audit } from "@/lib/audit";
import { revalidateMenu } from "@/lib/public-menu";

export const GET = route(async () => {
  const t = await requireTenant();
  const { qrCodes, scanAnalytics } = await cols();
  let list = await qrCodes.find({ restaurantId: t.restaurantId, deletedAt: null }).sort({ type: 1, label: 1 }).toArray();
  if (!list.some((q) => q.type === "restaurant")) {
    const now = new Date();
    const main = { _id: new ObjectId(), restaurantId: t.restaurantId, type: "restaurant" as const, label: "Main menu QR", tableCode: null, isActive: true, createdAt: now, updatedAt: now, deletedAt: null };
    await qrCodes.insertOne(main);
    list = [main, ...list];
  }
  const counts = await scanAnalytics
    .aggregate<{ _id: string | null; n: number }>([{ $match: { restaurantId: t.restaurantId, type: "visit" } }, { $group: { _id: "$tableCode", n: { $sum: 1 } } }])
    .toArray();
  list.sort((a, b) => (a.type === b.type ? a.label.localeCompare(b.label, undefined, { numeric: true }) : a.type === "restaurant" ? -1 : 1));
  return {
    brandedAllowed: t.limits.brandedQr,
    items: list.map((q) => ({ ...q, url: qrUrl(t.restaurant, q), scans: counts.find((c) => c._id === (q.tableCode ?? null))?.n ?? 0 })),
  };
});

/** Creates table QR codes. Table codes are permanent once printed. */
export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "qr.manage", write: true });
  const { labels } = await body(req, tableQrSchema);
  const { qrCodes } = await cols();
  const existing = await qrCodes.find({ restaurantId: t.restaurantId, type: "table", deletedAt: null }).toArray();
  if (existing.length + labels.length > t.limits.maxTables) throw badRequest(`Your plan allows up to ${t.limits.maxTables} table QR codes`);
  const used = new Set(existing.map((q) => q.tableCode));
  const now = new Date();
  const docs = labels.map((label) => {
    const base = tableCodeFrom(label);
    let code = base;
    for (let i = 2; used.has(code); i++) code = `${base}${i}`;
    used.add(code);
    return { _id: new ObjectId(), restaurantId: t.restaurantId, type: "table" as const, label, tableCode: code, isActive: true, createdAt: now, updatedAt: now, deletedAt: null };
  });
  await qrCodes.insertMany(docs);
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "qr.create_tables", { restaurantId: t.restaurantId, meta: { labels } });
  return { created: docs.length };
});
