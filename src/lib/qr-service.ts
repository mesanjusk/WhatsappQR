import "server-only";
import { cols } from "./db";
import { env } from "./env";
import { badRequest } from "./errors";
import { fetchImageBytes } from "./storage";
import { prepareLogo, PRINT_SIZES, renderQr, type PrintSize, type QrFormat, type QrStyle } from "./qr";
import { slugify } from "./slug";
import type { QrCodeDoc, RestaurantDoc } from "./types";

/** The permanent URL encoded in a QR code. Never includes anything that changes with menu edits. */
export function qrUrl(r: Pick<RestaurantDoc, "slug">, q: Pick<QrCodeDoc, "type" | "tableCode">) {
  const base = `${env.appUrl}/${r.slug}`;
  return q.type === "table" && q.tableCode ? `${base}?t=${encodeURIComponent(q.tableCode)}` : `${base}?s=qr`;
}

export function parseQrParams(sp: URLSearchParams) {
  const format = (sp.get("format") || "png") as QrFormat;
  const style = (sp.get("style") || "bw") as QrStyle;
  const size = (sp.get("size") || "qr") as PrintSize;
  if (!["png", "png-hd", "svg", "pdf"].includes(format)) throw badRequest("Invalid format");
  if (!["bw", "branded"].includes(style)) throw badRequest("Invalid style");
  if (!(size in PRINT_SIZES)) throw badRequest("Invalid size");
  return { format, style, size };
}

export async function qrFileResponse(r: RestaurantDoc, q: QrCodeDoc, sp: URLSearchParams, allowBranded: boolean) {
  const { format, style: requested, size } = parseQrParams(sp);
  const style = allowBranded ? requested : "bw";
  const theme = await (await cols()).themes.findOne({ restaurantId: r._id });
  const logoPng = await prepareLogo(await fetchImageBytes(r.logo));
  const out = await renderQr(
    { url: qrUrl(r, q), style, size, restaurantName: r.name, tableLabel: q.type === "table" ? q.label : null, logoPng, accent: theme?.primaryColor },
    format,
  );
  const name = `${slugify(r.name) || "menu"}-${q.type === "table" ? slugify(q.label) : "menu"}-${size}-${style}.${out.ext}`;
  const inline = sp.get("inline") === "1";
  return new Response(typeof out.body === "string" ? out.body : new Uint8Array(out.body), {
    headers: {
      "Content-Type": out.contentType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
      "Cache-Control": "private, max-age=60",
    },
  });
}
