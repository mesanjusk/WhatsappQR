import QRCode from "qrcode";
import * as opentype from "opentype.js";
import sharp from "sharp";
import { PDFDocument, rgb } from "pdf-lib";
import { readFileSync } from "node:fs";
import path from "node:path";

export type QrStyle = "bw" | "branded";
export type PrintSize = "qr" | "card" | "4x6" | "5x7" | "a5" | "a4";
export type QrFormat = "png" | "png-hd" | "svg" | "pdf";

export const PRINT_SIZES: Record<PrintSize, { label: string; w: number; h: number }> = {
  qr: { label: "QR code only", w: 4, h: 4 },
  card: { label: "3.6 × 2.1 in (table tent card)", w: 3.6, h: 2.1 },
  "4x6": { label: "4 × 6 in", w: 4, h: 6 },
  "5x7": { label: "5 × 7 in", w: 5, h: 7 },
  a5: { label: "A5 (148 × 210 mm)", w: 5.827, h: 8.268 },
  a4: { label: "A4 (210 × 297 mm)", w: 8.268, h: 11.693 },
};

const PT = 72; // points per inch
const QUIET = 4; // quiet zone in modules (ISO/IEC 18004)

type Prim =
  | { t: "rect"; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; sw?: number; rx?: number }
  | { t: "path"; d: string; fill: string }
  | { t: "image"; x: number; y: number; w: number; h: number; png: Buffer };

export interface QrDesignInput {
  url: string;
  style: QrStyle;
  size: PrintSize;
  restaurantName: string;
  tableLabel?: string | null;
  logoPng?: Buffer | null;
  accent?: string; // hex
}

let fonts: { bold: opentype.Font; semi: opentype.Font } | null = null;
function loadFonts() {
  if (!fonts) {
    const dir = path.join(process.cwd(), "src", "assets", "fonts");
    const parse = (f: string) => {
      const b = readFileSync(path.join(dir, f));
      return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    };
    fonts = { bold: parse("poppins-latin-700-normal.woff"), semi: parse("poppins-latin-600-normal.woff") };
  }
  return fonts;
}

function latinOnly(s: string) {
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, "").replace(/\s+/g, " ").trim();
}

/** Converts text to a centred vector path so output never depends on installed fonts. */
function textPath(text: string, weight: "bold" | "semi", cx: number, baseline: number, size: number, maxWidth: number, align: "center" | "left" = "center") {
  const f = loadFonts()[weight];
  const clean = latinOnly(text);
  if (!clean) return { d: "", size: 0 };
  let s = size;
  while (s > 4 && f.getAdvanceWidth(clean, s) > maxWidth) s -= 0.5;
  const w = f.getAdvanceWidth(clean, s);
  const x = align === "center" ? cx - w / 2 : cx;
  return { d: f.getPath(clean, x, baseline, s).toPathData(2), size: s };
}

function contrastOk(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (1.05) / (L + 0.05) >= 4.5; // vs white background
}

/** QR modules as one SVG path at (x,y) with total side `side` (quiet zone included). */
function qrPrims(url: string, x: number, y: number, side: number, style: QrStyle, color: string, logoPng?: Buffer | null): Prim[] {
  const qr = QRCode.create(url, { errorCorrectionLevel: style === "branded" ? "H" : "M" });
  const n = qr.modules.size;
  const total = n + QUIET * 2;
  const m = side / total;
  const prims: Prim[] = [{ t: "rect", x, y, w: side, h: side, fill: "#FFFFFF" }];
  // Logo hole (branded): ≤ ~5% of symbol area, safely below level-H 30% recovery capacity.
  let hole: { a: number; b: number } | null = null;
  if (style === "branded" && logoPng) {
    const holeMods = Math.floor(n * 0.24) | 1; // odd so it centres
    const a = Math.floor((n - holeMods) / 2);
    hole = { a, b: a + holeMods };
  }
  let d = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      const inHole = (cc: number) => hole && r >= hole.a && r < hole.b && cc >= hole.a && cc < hole.b;
      if (qr.modules.get(r, c) && !inHole(c)) {
        let run = 1;
        while (c + run < n && qr.modules.get(r, c + run) && !inHole(c + run)) run++;
        const px = x + (c + QUIET) * m;
        const py = y + (r + QUIET) * m;
        d += `M${px.toFixed(3)} ${py.toFixed(3)}h${(run * m).toFixed(3)}v${m.toFixed(3)}h${(-run * m).toFixed(3)}z`;
        c += run;
      } else c++;
    }
  }
  prims.push({ t: "path", d, fill: color });
  if (hole && logoPng) {
    const hx = x + (hole.a + QUIET) * m;
    const hs = (hole.b - hole.a) * m;
    const pad = m * 0.6;
    prims.push({ t: "rect", x: hx + pad, y: hx - x + y + pad, w: hs - pad * 2, h: hs - pad * 2, fill: "#FFFFFF", rx: m });
    prims.push({ t: "image", x: hx + pad * 2, y: hx - x + y + pad * 2, w: hs - pad * 4, h: hs - pad * 4, png: logoPng });
  }
  return prims;
}

function layout(input: QrDesignInput): { W: number; H: number; prims: Prim[] } {
  const spec = PRINT_SIZES[input.size];
  const W = spec.w * PT;
  const H = spec.h * PT;
  const accent = input.style === "branded" && input.accent && contrastOk(input.accent) ? input.accent : "#111111";
  // Modules use a darkened brand colour (≥ 7:1 contrast) for reliable scanning.
  const qrColor = input.style === "branded" ? darken(accent, 0.45) : "#000000";
  const logo = input.style === "branded" ? input.logoPng : null;
  const prims: Prim[] = [{ t: "rect", x: 0, y: 0, w: W, h: H, fill: "#FFFFFF" }];

  if (input.size === "qr") {
    prims.push(...qrPrims(input.url, 0, 0, W, input.style, qrColor, logo));
    return { W, H, prims };
  }

  const inset = Math.min(W, H) * 0.05;
  prims.push({ t: "rect", x: inset, y: inset, w: W - inset * 2, h: H - inset * 2, stroke: accent, sw: Math.max(1.2, W * 0.006), rx: inset * 0.8 });

  if (input.size === "card") {
    const qs = H * 0.78;
    const qx = inset * 1.6;
    const qy = (H - qs) / 2;
    prims.push(...qrPrims(input.url, qx, qy, qs, input.style, qrColor, logo));
    const colX = qx + qs + inset;
    const colW = W - colX - inset * 1.8;
    const cx = colX + colW / 2;
    let yy = H * 0.2;
    if (input.logoPng) {
      const ls = H * 0.2;
      prims.push({ t: "image", x: cx - ls / 2, y: yy - ls * 0.4, w: ls, h: ls, png: input.logoPng });
      yy += ls * 0.8;
    }
    const name = textPath(input.restaurantName, "bold", cx, yy + H * 0.08, H * 0.11, colW);
    if (name.d) prims.push({ t: "path", d: name.d, fill: "#111111" });
    yy += H * 0.08 + H * 0.12;
    if (input.tableLabel) {
      const tl = textPath(input.tableLabel, "semi", cx, yy, H * 0.085, colW);
      if (tl.d) prims.push({ t: "path", d: tl.d, fill: accent });
      yy += H * 0.12;
    }
    const scan = textPath("Scan to View Menu", "bold", cx, Math.max(yy + H * 0.02, H * 0.7), H * 0.085, colW);
    prims.push({ t: "path", d: scan.d, fill: accent });
    const pb = textPath("Powered by S K Digital", "semi", cx, H - inset * 1.8, H * 0.045, colW);
    prims.push({ t: "path", d: pb.d, fill: "#6B7280" });
    return { W, H, prims };
  }

  const cx = W / 2;
  const contentW = W - inset * 4;
  let y = inset + H * 0.05;
  if (input.logoPng) {
    const ls = Math.min(W * 0.2, H * 0.11);
    prims.push({ t: "image", x: cx - ls / 2, y, w: ls, h: ls, png: input.logoPng });
    y += ls + H * 0.02;
  }
  const nameSize = W * 0.075;
  const name = textPath(input.restaurantName, "bold", cx, y + nameSize, nameSize, contentW);
  if (name.d) prims.push({ t: "path", d: name.d, fill: "#111111" });
  y += nameSize * 1.5;
  if (input.tableLabel) {
    const ts = W * 0.05;
    const tl = textPath(input.tableLabel, "semi", cx, y + ts, ts, contentW);
    if (tl.d) prims.push({ t: "path", d: tl.d, fill: accent });
    y += ts * 1.7;
  }
  const footerH = H * 0.16;
  const qs = Math.min(W * 0.72, H - y - footerH - inset);
  prims.push(...qrPrims(input.url, cx - qs / 2, y, qs, input.style, qrColor, logo));
  y += qs + H * 0.015;
  const scanSize = W * 0.065;
  const scan = textPath("Scan to View Menu", "bold", cx, y + scanSize, scanSize, contentW);
  prims.push({ t: "path", d: scan.d, fill: accent });
  const pb = textPath("Powered by S K Digital - Mahi Creation", "semi", cx, H - inset - H * 0.025, W * 0.028, contentW);
  prims.push({ t: "path", d: pb.d, fill: "#6B7280" });
  return { W, H, prims };
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function renderSvg(input: QrDesignInput): string {
  const { W, H, prims } = layout(input);
  const spec = PRINT_SIZES[input.size];
  const body = prims
    .map((p) => {
      if (p.t === "rect")
        return `<rect x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" width="${p.w.toFixed(2)}" height="${p.h.toFixed(2)}"${p.rx ? ` rx="${p.rx.toFixed(2)}"` : ""} fill="${p.fill ?? "none"}"${p.stroke ? ` stroke="${p.stroke}" stroke-width="${p.sw}"` : ""}/>`;
      if (p.t === "path") return p.d ? `<path d="${p.d}" fill="${p.fill}"/>` : "";
      return `<image x="${p.x.toFixed(2)}" y="${p.y.toFixed(2)}" width="${p.w.toFixed(2)}" height="${p.h.toFixed(2)}" preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,${p.png.toString("base64")}"/>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${spec.w}in" height="${spec.h}in" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}"><title>${esc(input.restaurantName)} – ${esc(input.url)}</title>${body}</svg>`;
}

/** Raster export. 'png' = screen size; 'png-hd' = 300 DPI print resolution. */
export async function renderPng(input: QrDesignInput, hd: boolean): Promise<Buffer> {
  const svg = renderSvg(input);
  const spec = PRINT_SIZES[input.size];
  const dpi = hd ? 300 : input.size === "qr" ? 256 : 150; // qr-only non-HD ≈ 1024 px
  return sharp(Buffer.from(svg), { density: dpi })
    .resize(Math.round(spec.w * dpi), Math.round(spec.h * dpi), { fit: "fill" })
    .flatten({ background: "#ffffff" })
    .png({ compressionLevel: 9 })
    .withMetadata({ density: dpi })
    .toBuffer();
}

function darken(hex: string, amount: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - amount)));
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function hexToRgb(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Vector PDF (QR modules and text are paths; only the logo is raster). */
export async function renderPdf(input: QrDesignInput): Promise<Buffer> {
  const { W, H, prims } = layout(input);
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${latinOnly(input.restaurantName) || "Menu"} QR`);
  pdf.setCreator("SK QR Menu – S K Digital");
  const page = pdf.addPage([W, H]);
  for (const p of prims) {
    if (p.t === "rect") {
      const d = p.rx
        ? `M${p.x + p.rx} ${p.y}h${p.w - 2 * p.rx}a${p.rx} ${p.rx} 0 0 1 ${p.rx} ${p.rx}v${p.h - 2 * p.rx}a${p.rx} ${p.rx} 0 0 1 ${-p.rx} ${p.rx}h${-(p.w - 2 * p.rx)}a${p.rx} ${p.rx} 0 0 1 ${-p.rx} ${-p.rx}v${-(p.h - 2 * p.rx)}a${p.rx} ${p.rx} 0 0 1 ${p.rx} ${-p.rx}z`
        : `M${p.x} ${p.y}h${p.w}v${p.h}h${-p.w}z`;
      page.drawSvgPath(d, {
        x: 0, y: H,
        color: p.fill ? hexToRgb(p.fill) : undefined,
        borderColor: p.stroke ? hexToRgb(p.stroke) : undefined,
        borderWidth: p.stroke ? p.sw : undefined,
      });
    } else if (p.t === "path") {
      if (p.d) page.drawSvgPath(p.d, { x: 0, y: H, color: hexToRgb(p.fill) });
    } else {
      const img = await pdf.embedPng(p.png);
      const scale = Math.min(p.w / img.width, p.h / img.height);
      const iw = img.width * scale;
      const ih = img.height * scale;
      page.drawImage(img, { x: p.x + (p.w - iw) / 2, y: H - p.y - p.h + (p.h - ih) / 2, width: iw, height: ih });
    }
  }
  return Buffer.from(await pdf.save());
}

export async function prepareLogo(bytes: Buffer | null): Promise<Buffer | null> {
  if (!bytes) return null;
  try {
    return await sharp(bytes).resize(400, 400, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  } catch {
    return null;
  }
}

export async function renderQr(input: QrDesignInput, format: QrFormat): Promise<{ body: Buffer | string; contentType: string; ext: string }> {
  if (format === "svg") return { body: renderSvg(input), contentType: "image/svg+xml", ext: "svg" };
  if (format === "pdf") return { body: await renderPdf(input), contentType: "application/pdf", ext: "pdf" };
  return { body: await renderPng(input, format === "png-hd"), contentType: "image/png", ext: "png" };
}
