import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { findOwned } from "@/lib/tenant-helpers";
import { fetchImageBytes } from "@/lib/storage";
import { prepareLogo, renderPng, type PrintSize, type QrStyle } from "@/lib/qr";
import { decodeQrPng } from "@/lib/qr-verify";
import { qrUrl } from "@/lib/qr-service";

/** Scan test: renders every print design and decodes it like a phone camera would. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const t = await requireTenant();
  const q = await findOwned((await cols()).qrCodes, (await ctx.params).id, t.restaurantId, "QR code");
  const url = qrUrl(t.restaurant, q);
  const theme = await (await cols()).themes.findOne({ restaurantId: t.restaurantId });
  const logoPng = await prepareLogo(await fetchImageBytes(t.restaurant.logo));
  const styles: QrStyle[] = t.limits.brandedQr ? ["bw", "branded"] : ["bw"];
  const sizes: PrintSize[] = ["qr", "card", "4x6", "5x7", "a5", "a4"];
  const results = [];
  for (const style of styles) {
    for (const size of sizes) {
      const png = await renderPng({ url, style, size, restaurantName: t.restaurant.name, tableLabel: q.type === "table" ? q.label : null, logoPng, accent: theme?.primaryColor }, false);
      const decoded = await decodeQrPng(png);
      results.push({ style, size, ok: decoded === url, decoded });
    }
  }
  return { url, passed: results.every((r) => r.ok), results };
});
