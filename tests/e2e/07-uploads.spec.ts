import { expect, test } from "@playwright/test";
import sharp from "sharp";
import { OWNER_A, anon, apiAs, json } from "./helpers";

const file = (name: string, mimeType: string, buffer: Buffer) => ({ file: { name, mimeType, buffer }, kind: "item" });

test("image uploads: valid images accepted and re-encoded; fake, oversized and unauthenticated uploads rejected", async () => {
  const api = await apiAs(OWNER_A.phone, OWNER_A.password);
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#e07a2f" } }).jpeg().toBuffer();
  const ok = await json<{ image: { url: string } }>(await api.post("/api/dashboard/upload", { multipart: file("dish.jpg", "image/jpeg", jpg) }));
  expect(ok.image.url).toMatch(/^\/api\/media\/[a-f0-9]{24}$|^https:\/\/res\.cloudinary\.com\//);

  // Served back as a safe image
  if (ok.image.url.startsWith("/api/media/")) {
    const media = await (await anon()).get(ok.image.url);
    expect(media.status()).toBe(200);
    expect(media.headers()["content-type"]).toBe("image/webp");
    expect(media.headers()["x-content-type-options"]).toBe("nosniff");
  }

  // A script renamed to .jpg is rejected by content sniffing
  const fake = await api.post("/api/dashboard/upload", { multipart: file("evil.jpg", "image/jpeg", Buffer.from("<script>alert(1)</script>")) });
  expect(fake.status()).toBe(400);
  const svg = await api.post("/api/dashboard/upload", { multipart: file("x.svg", "image/svg+xml", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>')) });
  expect(svg.status()).toBe(400);

  // Oversized (> 5 MB)
  const big = Buffer.concat([jpg, Buffer.alloc(6 * 1024 * 1024)]);
  expect((await api.post("/api/dashboard/upload", { multipart: file("big.jpg", "image/jpeg", big) })).status()).toBe(400);

  // Not logged in
  const ctx = await anon();
  expect((await ctx.post("/api/dashboard/upload", { multipart: file("dish.jpg", "image/jpeg", jpg) })).status()).toBe(401);

  // Item images must be our own storage URLs
  const { items } = await json<{ items: { _id: string; name: string }[] }>(await api.get("/api/dashboard/items"));
  const id = items.find((i) => i.name === "Dal Tadka")!._id;
  expect((await api.patch(`/api/dashboard/items/${id}`, { data: { image: { url: "https://evil.example/x.jpg", provider: "cloudinary" } } })).status()).toBe(400);
  await json(await api.patch(`/api/dashboard/items/${id}`, { data: { image: ok.image } }));
});
