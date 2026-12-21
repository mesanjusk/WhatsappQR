import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { decodeQrPng } from "@/lib/qr-verify";
import { PDFDocument } from "pdf-lib";
import { PRINT_SIZES, prepareLogo, renderPdf, renderPng, renderSvg, type PrintSize, type QrStyle } from "@/lib/qr";

const URL = "https://menu.sanjusk.in/vanasthali?t=table07";

const decode = decodeQrPng;

async function makeLogo() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="90" fill="#C2410C"/><text x="100" y="125" font-size="80" text-anchor="middle" fill="#fff">V</text></svg>`;
  return prepareLogo(await sharp(Buffer.from(svg)).png().toBuffer());
}

describe("QR rendering", () => {
  const sizes = Object.keys(PRINT_SIZES) as PrintSize[];
  const styles: QrStyle[] = ["bw", "branded"];

  for (const size of sizes) {
    for (const style of styles) {
      it(`PNG 300 DPI ${size}/${style} decodes to the menu URL with correct pixel size`, async () => {
        const logo = await makeLogo();
        const png = await renderPng({ url: URL, style, size, restaurantName: "Vanasthali Family Restaurant", tableLabel: "Table 07", logoPng: logo, accent: "#9F1239" }, true);
        const meta = await sharp(png).metadata();
        expect(meta.width).toBe(Math.round(PRINT_SIZES[size].w * 300));
        expect(meta.height).toBe(Math.round(PRINT_SIZES[size].h * 300));
        expect(await decode(png)).toBe(URL);
      });
    }
  }

  it("standard PNG and SVG are valid and decodable", async () => {
    const input = { url: URL, style: "bw" as const, size: "qr" as const, restaurantName: "Test" };
    const png = await renderPng(input, false);
    expect((await sharp(png).metadata()).width).toBe(1024);
    expect(await decode(png)).toBe(URL);
    const svg = renderSvg(input);
    expect(svg).toContain("<svg");
    const rasterised = await sharp(Buffer.from(svg), { density: 200 }).png().toBuffer();
    expect(await decode(rasterised)).toBe(URL);
  });

  it("low-contrast brand colours fall back to near-black modules", async () => {
    const png = await renderPng({ url: URL, style: "branded", size: "qr", restaurantName: "X", accent: "#FDE68A" }, false);
    expect(await decode(png)).toBe(URL);
  });

  it("PDF export has the exact physical page size", async () => {
    for (const size of ["card", "a4", "4x6"] as PrintSize[]) {
      const pdf = await renderPdf({ url: URL, style: "branded", size, restaurantName: "Vanasthali", logoPng: await makeLogo(), accent: "#059669" });
      const doc = await PDFDocument.load(pdf);
      const page = doc.getPage(0);
      expect(page.getWidth()).toBeCloseTo(PRINT_SIZES[size].w * 72, 1);
      expect(page.getHeight()).toBeCloseTo(PRINT_SIZES[size].h * 72, 1);
    }
  });

  it("handles non-Latin restaurant names without throwing", async () => {
    const pdf = await renderPdf({ url: URL, style: "bw", size: "a5", restaurantName: "वनस्थली" });
    expect(pdf.length).toBeGreaterThan(500);
  });
});
