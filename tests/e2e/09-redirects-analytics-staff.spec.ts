import { expect, test } from "@playwright/test";
import { ADMIN, OWNER_A, OWNER_B, STAFF_A, anon, apiAs, db, fakeIp, json, updateProfile } from "./helpers";

const REAL_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
type Totals = { visits: number; estimatedUnique: number; qr: number; table: number; direct: number };

test("visits are tracked by source (QR, table, direct) and bots are excluded", async ({ browser }) => {
  const owner = await apiAs(OWNER_B.phone, OWNER_B.password);
  const before = (await json<{ totals: Totals }>(await owner.get("/api/dashboard/analytics?range=7d"))).totals;
  await json(await owner.post("/api/dashboard/qr", { data: { labels: ["Table 5"] } }));

  const ctx = await browser.newContext({ userAgent: REAL_UA, viewport: { width: 400, height: 800 } });
  const page = await ctx.newPage();
  for (const q of ["?s=qr", "?t=table5", ""]) {
    const beacon = page.waitForRequest((r) => r.url().endsWith("/api/track") && r.method() === "POST");
    await page.goto(`/cafe-mahi${q}`);
    await beacon;
  }
  await ctx.close();

  // A bot and a link-preview fetcher are ignored
  const bot = await anon();
  for (const ua of ["Googlebot/2.1 (+http://www.google.com/bot.html)", "WhatsApp/2.23.20.0", "Mozilla/5.0 HeadlessChrome/120"]) {
    expect((await bot.post("/api/track", { data: { slug: "cafe-mahi", type: "visit", s: "qr" }, headers: { "user-agent": ua } })).status()).toBe(204);
  }
  // Logged-in owner previewing their own menu is not counted
  await owner.post("/api/track", { data: { slug: "cafe-mahi", type: "visit" }, headers: { "user-agent": REAL_UA } });

  await expect.poll(async () => (await json<{ totals: Totals }>(await owner.get("/api/dashboard/analytics?range=7d"))).totals.visits).toBe(before.visits + 3);
  const after = await json<{ totals: Totals; tables: { tableCode: string; count: number }[] }>(await owner.get("/api/dashboard/analytics?range=7d"));
  expect(after.totals.qr - before.qr).toBe(1);
  expect(after.totals.table - before.table).toBe(1);
  expect(after.totals.direct - before.direct).toBe(1);
  expect(after.totals.estimatedUnique).toBeGreaterThanOrEqual(1);

  const csv = await owner.get("/api/dashboard/analytics/export?range=7d");
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");

  // Stored analytics records contain no IP address
  const { db: d, client } = await db();
  const doc = await d.collection("scanAnalytics").findOne({});
  await client.close();
  expect(Object.keys(doc!)).not.toContain("ip");
  expect(JSON.stringify(doc)).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
});

test("changing the slug keeps old links and printed QR codes working via a permanent redirect", async () => {
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  const { items } = await json<{ items: { id: string }[] }>(await admin.get("/api/admin/restaurants?q=vanasthali"));
  await json(await admin.patch(`/api/admin/restaurants/${items[0].id}`, { data: { slug: "vanasthali-nagpur" } }));
  const ctx = await anon();
  const res = await ctx.get("/vanasthali?t=table1", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers()["location"]).toMatch(/\/vanasthali-nagpur\?t=table1$/);
  const page = await ctx.get("/vanasthali-nagpur");
  expect(page.status()).toBe(200);
  expect(await page.text()).toContain("Paneer Tikka");
  // Owners can't change their own slug
  const owner = await apiAs(OWNER_A.phone, OWNER_A.password);
  await json(await updateProfile(owner, { slug: "hijack" })); // accepted, but slug is ignored
  expect((await ctx.get("/hijack")).status()).toBe(404);
  // New QR URLs use the new slug
  const qr = await json<{ items: { url: string }[] }>(await owner.get("/api/dashboard/qr"));
  expect(qr.items[0].url).toContain("/vanasthali-nagpur?");
});

test("staff permissions: availability-only staff can mark sold out but not edit prices or settings", async () => {
  const owner = await apiAs(OWNER_A.phone, OWNER_A.password);
  const invite = await json<{ link: string }>(await owner.post("/api/dashboard/staff", { data: { name: "Waiter One", phone: STAFF_A.phone, permissions: ["availability.edit"] } }));
  const ctx = await anon();
  await json(await ctx.post("/api/auth/accept-invite", { data: { token: new URL(invite.link).searchParams.get("token"), password: STAFF_A.password }, headers: { "x-forwarded-for": fakeIp() } }));
  const staff = await apiAs(STAFF_A.phone, STAFF_A.password);
  const { items } = await json<{ items: { _id: string; name: string }[] }>(await staff.get("/api/dashboard/items"));
  const id = items.find((i) => i.name === "Dal Tadka")!._id;
  await json(await staff.patch(`/api/dashboard/items/${id}`, { data: { isAvailable: false } }));
  expect((await staff.patch(`/api/dashboard/items/${id}`, { data: { price: 1 } })).status()).toBe(403);
  expect((await staff.post("/api/dashboard/categories", { data: { name: "X" } })).status()).toBe(403);
  expect((await staff.put("/api/dashboard/theme", { data: { preset: "royal-dark" } })).status()).toBe(403);
  expect((await staff.get("/api/dashboard/export/backup")).status()).toBe(403);
  expect((await staff.post("/api/dashboard/staff", { data: { name: "Y", phone: "9876500099" } })).status()).toBe(403);
  await json(await staff.patch(`/api/dashboard/items/${id}`, { data: { isAvailable: true } }));
});

test("super admin actions are audited; permanent delete needs the slug typed", async () => {
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  const { items } = await json<{ items: { id: string; slug: string }[] }>(await admin.get("/api/admin/restaurants?q=admin-menu"));
  const r = items[0];
  expect((await admin.delete(`/api/admin/restaurants/${r.id}`)).status()).toBe(400);
  expect((await admin.delete(`/api/admin/restaurants/${r.id}`, { data: { confirm: "wrong" } })).status()).toBe(400);
  await json(await admin.delete(`/api/admin/restaurants/${r.id}`, { data: { confirm: r.slug } }));
  expect((await anon().then((c) => c.get(`/${r.slug}`))).status()).toBe(404);
  const { db: d, client } = await db();
  const actions = await d.collection("auditLogs").distinct("action");
  await client.close();
  expect(actions).toEqual(expect.arrayContaining(["restaurant.create", "restaurant.delete_permanent", "menu.import", "subscription.update", "payment.record"]));
});

test("login is rate limited", async () => {
  const ctx = await anon();
  const ip = "10.9.9.9";
  let last = 0;
  for (let i = 0; i < 12; i++) {
    last = (await ctx.post("/api/auth/login", { data: { email: "nobody@e2e.test", password: "WrongPassword1" }, headers: { "x-forwarded-for": ip } })).status();
  }
  expect(last).toBe(429);
});
