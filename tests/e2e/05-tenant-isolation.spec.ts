import { expect, test } from "@playwright/test";
import { OWNER_A, OWNER_B, apiAs, json } from "./helpers";

type Item = { _id: string; name: string; price: number; restaurantId: string };

test("restaurant B cannot read or change restaurant A's data", async () => {
  const a = await apiAs(OWNER_A.phone, OWNER_A.password);
  const b = await apiAs(OWNER_B.phone, OWNER_B.password);
  const aItems = (await json<{ items: Item[] }>(await a.get("/api/dashboard/items"))).items;
  const aCats = (await json<{ items: { _id: string }[] }>(await a.get("/api/dashboard/categories"))).items;
  const aSubs = (await json<{ items: { _id: string }[] }>(await a.get("/api/dashboard/subcategories"))).items;
  const aQr = (await json<{ items: { _id: string }[] }>(await a.get("/api/dashboard/qr"))).items;
  const target = aItems.find((i) => i.name === "Paneer Tikka")!;

  // B sees only its own (empty) data
  expect((await json<{ items: Item[] }>(await b.get("/api/dashboard/items"))).items).toHaveLength(0);
  expect((await json<{ items: unknown[] }>(await b.get("/api/dashboard/categories"))).items).toHaveLength(0);

  // Direct object access by id → 404
  expect((await b.get(`/api/dashboard/items/${target._id}`)).status()).toBe(404);
  expect((await b.patch(`/api/dashboard/items/${target._id}`, { data: { price: 1 } })).status()).toBe(404);
  expect((await b.delete(`/api/dashboard/items/${target._id}`)).status()).toBe(404);
  expect((await b.post(`/api/dashboard/items/${target._id}/duplicate`)).status()).toBe(404);
  expect((await b.patch(`/api/dashboard/categories/${aCats[0]._id}`, { data: { name: "Hacked" } })).status()).toBe(404);
  expect((await b.delete(`/api/dashboard/categories/${aCats[0]._id}`, { data: { strategy: "delete_all" } })).status()).toBe(404);
  expect((await b.patch(`/api/dashboard/subcategories/${aSubs[0]._id}`, { data: { name: "Hacked" } })).status()).toBe(404);
  expect((await b.get(`/api/dashboard/qr/${aQr[0]._id}/download?format=png`)).status()).toBe(404);

  // Creating items in A's category from B is rejected
  expect([400, 404]).toContain((await b.post("/api/dashboard/items", { data: { name: "X", price: 1, categoryId: aCats[0]._id } })).status());
  expect((await json<{ items: Item[] }>(await a.get("/api/dashboard/items"))).items.map((i) => i.name)).not.toContain("X");

  // Bulk operations and reorder ignore foreign ids
  for (const data of [
    { ids: [target._id], action: "price", mode: "amount", value: -200 },
    { ids: [target._id], action: "availability", isAvailable: false },
    { ids: [target._id], action: "delete" },
  ]) {
    const bulk = await json<{ modified: number }>(await b.post("/api/dashboard/items/bulk", { data }));
    expect(bulk.modified).toBe(0);
  }
  await b.post("/api/dashboard/items/reorder", { data: { ids: [target._id] } });

  // Spoofing restaurantId in the body has no effect
  const own = await json<{ id: string }>(await b.post("/api/dashboard/categories", { data: { name: "Drinks", restaurantId: aItems[0].restaurantId } }));
  const bCats = (await json<{ items: { _id: string; name: string }[] }>(await b.get("/api/dashboard/categories"))).items;
  expect(bCats.map((c) => c._id)).toContain(own.id);
  const aCatsAfter = (await json<{ items: { name: string }[] }>(await a.get("/api/dashboard/categories"))).items;
  expect(aCatsAfter.map((c) => c.name)).not.toContain("Drinks");

  // Owners cannot use super admin APIs
  for (const path of ["/api/admin/restaurants", "/api/admin/stats", "/api/admin/subscriptions", "/api/admin/settings"]) {
    expect((await b.get(path)).status(), path).toBe(403);
  }

  // A's data is untouched
  const again = await json<{ item: Item }>(await a.get(`/api/dashboard/items/${target._id}`));
  expect(again.item.price).toBe(299);
  expect((await json<{ items: unknown[] }>(await a.get("/api/dashboard/categories"))).items).toHaveLength(2);
});

test("owner cannot open the super admin UI", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("WhatsApp number").fill(OWNER_B.phone);
  await page.getByLabel("Password", { exact: true }).fill(OWNER_B.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin/);
});
