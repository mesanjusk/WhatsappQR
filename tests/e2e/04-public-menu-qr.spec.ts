import { expect, test } from "@playwright/test";
import sharp from "sharp";
import jsQR from "jsqr";
import { OWNER_A, anon, apiAs, json, updateProfile } from "./helpers";

type Qr = { _id: string; type: string; tableCode: string | null; url: string };

/** Decodes like a phone camera would: at a few realistic resolutions. */
async function decode(buf: Buffer) {
  for (const width of [1000, 640, 1600]) {
    const { data, info } = await sharp(buf).resize({ width, withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const r = jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
    if (r) return r;
  }
  return null;
}

test("public menu opens without login and shows the dishes", async ({ page }) => {
  await page.goto("/vanasthali");
  await expect(page.getByRole("heading", { name: "Vanasthali Family Restaurant", level: 1 })).toBeVisible();
  await expect(page.getByText("Paneer Tikka").first()).toBeVisible();
  await expect(page.getByText("Dal Tadka").first()).toBeVisible();
  await expect(page.getByText("Powered by S K Digital")).toBeVisible();
  // No ordering or payment UI.
  await expect(page.getByRole("button", { name: /add to cart|order now|pay/i })).toHaveCount(0);
});

test("unknown restaurant shows 404", async () => {
  const ctx = await anon();
  expect((await ctx.get("/no-such-restaurant-xyz")).status()).toBe(404);
});

test("downloaded QR codes decode to the correct menu URL and table", async () => {
  const api = await apiAs(OWNER_A.phone, OWNER_A.password);
  await json(await api.post("/api/dashboard/qr", { data: { labels: ["Table 1", "Table 2"] } }));
  const { items } = await json<{ items: Qr[] }>(await api.get("/api/dashboard/qr"));
  const main = items.find((q) => q.type === "restaurant")!;
  const t1 = items.find((q) => q.tableCode === "table1")!;
  expect(main.url).toBe("http://localhost:3100/vanasthali?s=qr");
  expect(t1.url).toBe("http://localhost:3100/vanasthali?t=table1");

  for (const [style, size] of [["bw", "qr"], ["branded", "qr"], ["bw", "card"], ["branded", "a4"]] as const) {
    const res = await api.get(`/api/dashboard/qr/${main._id}/download?format=png-hd&style=${style}&size=${size}`);
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(await decode(await res.body()), `${style}/${size}`).toBe(main.url);
  }
  const t1png = await api.get(`/api/dashboard/qr/${t1._id}/download?format=png`);
  expect(await decode(await t1png.body())).toBe(t1.url);

  const svg = await api.get(`/api/dashboard/qr/${main._id}/download?format=svg&style=branded&size=card`);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");
  expect(svg.headers()["content-disposition"]).toContain("attachment");
  const pdf = await api.get(`/api/dashboard/qr/${main._id}/download?format=pdf&size=a5`);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");

  const verify = await json<{ passed: boolean }>(await api.get(`/api/dashboard/qr/${main._id}/verify`));
  expect(verify.passed).toBe(true);
});

test("the scanned URL opens the menu, with the table name for table QR codes", async ({ page }) => {
  await page.goto("/vanasthali?t=table2");
  await expect(page.getByText("Table 2").first()).toBeVisible();
});

test("price changes are visible on the public menu immediately, without regenerating the QR", async ({ page }) => {
  const api = await apiAs(OWNER_A.phone, OWNER_A.password);
  const before = await json<{ items: Qr[] }>(await api.get("/api/dashboard/qr"));
  await page.goto("/vanasthali");
  await expect(page.getByText("₹280").first()).toBeVisible();

  const { items } = await json<{ items: { _id: string; name: string }[] }>(await api.get("/api/dashboard/items"));
  const tikka = items.find((i) => i.name === "Paneer Tikka")!;
  await json(await api.patch(`/api/dashboard/items/${tikka._id}`, { data: { price: 299 } }));

  await page.reload();
  await expect(page.getByText("₹299").first()).toBeVisible();
  await expect(page.getByText("₹280")).toHaveCount(0);

  // Mark sold out → shown as sold out
  await json(await api.patch(`/api/dashboard/items/${tikka._id}`, { data: { isAvailable: false } }));
  await page.reload();
  await expect(page.getByText(/sold out/i).first()).toBeVisible();
  await json(await api.patch(`/api/dashboard/items/${tikka._id}`, { data: { isAvailable: true } }));

  const after = await json<{ items: Qr[] }>(await api.get("/api/dashboard/qr"));
  expect(after.items.map((q) => q.url)).toEqual(before.items.map((q) => q.url));
});

test("language switch shows Hindi translation with English fallback", async ({ page }) => {
  const api = await apiAs(OWNER_A.phone, OWNER_A.password);
  await json(await updateProfile(api, { languages: ["en", "hi", "mr"], defaultLanguage: "en" }));
  const { items } = await json<{ items: { _id: string; name: string }[] }>(await api.get("/api/dashboard/items"));
  const tikka = items.find((i) => i.name === "Paneer Tikka")!;
  await json(await api.patch(`/api/dashboard/items/${tikka._id}`, { data: { translations: { hi: { name: "पनीर टिक्का" } } } }));
  await page.goto("/vanasthali");
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByLabel("Language", { exact: true }).selectOption("hi");
  await expect(page.getByText("पनीर टिक्का").first()).toBeVisible();
  await expect(page.getByText("Dal Tadka").first()).toBeVisible(); // fallback
});
