import { expect, test } from "@playwright/test";
import { ADMIN, OWNER_B, anon, apiAs, json } from "./helpers";

async function restaurantB() {
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  const { items } = await json<{ items: { id: string; slug: string }[] }>(await admin.get("/api/admin/restaurants?q=cafe-mahi"));
  return { admin, id: items[0].id, slug: items[0].slug };
}
const day = 86400_000;

test("suspended restaurant: public menu unavailable, owner read-only, data kept; reactivation restores", async ({ page }) => {
  const { admin, id, slug } = await restaurantB();
  const owner = await apiAs(OWNER_B.email, OWNER_B.password);
  const cat = await json<{ id: string }>(await owner.post("/api/dashboard/categories", { data: { name: "Hot Coffee" } }));
  await json(await owner.post("/api/dashboard/items", { data: { name: "Filter Coffee", price: 60, categoryId: cat.id } }));
  await page.goto(`/${slug}`);
  await expect(page.getByText("Hot Coffee").first()).toBeVisible();

  await json(await admin.patch(`/api/admin/restaurants/${id}`, { data: { status: "suspended" } }));
  await page.reload();
  await expect(page.getByText("Menu temporarily unavailable")).toBeVisible();
  await expect(page.getByText("Hot Coffee")).toHaveCount(0);
  const write = await owner.post("/api/dashboard/categories", { data: { name: "Cold Coffee" } });
  expect(write.status()).toBe(403);
  // Owner can still read their data
  expect((await json<{ items: unknown[] }>(await owner.get("/api/dashboard/categories"))).items.length).toBeGreaterThan(0);

  await json(await admin.patch(`/api/admin/restaurants/${id}`, { data: { status: "active" } }));
  await page.reload();
  await expect(page.getByText("Hot Coffee").first()).toBeVisible();
});

test("expired subscription follows the configured behaviour and never deletes data", async ({ page }) => {
  const { admin, id, slug } = await restaurantB();
  const sub = (d: number) => ({ planId: null, billingCycle: "monthly", startDate: new Date(Date.now() - 60 * day).toISOString(), expiryDate: new Date(Date.now() + d * day).toISOString(), graceDays: 3, amount: 499 });

  // Within grace period → still visible
  await json(await admin.put(`/api/admin/restaurants/${id}/subscription`, { data: sub(-1) }));
  await page.goto(`/${slug}`);
  await expect(page.getByText("Hot Coffee").first()).toBeVisible();

  // After grace → unavailable (default platform behaviour)
  await json(await admin.put(`/api/admin/restaurants/${id}/subscription`, { data: sub(-10) }));
  await page.reload();
  await expect(page.getByText("Menu temporarily unavailable")).toBeVisible();
  const list = await json<{ items: { subscription: { status: string } }[] }>(await admin.get("/api/admin/restaurants?subscription=expired"));
  expect(list.items).toHaveLength(1);

  // Per-restaurant override: keep visible
  await json(await admin.patch(`/api/admin/restaurants/${id}`, { data: { expiryBehaviour: "keep_visible" } }));
  await page.reload();
  await expect(page.getByText("Hot Coffee").first()).toBeVisible();
  await json(await admin.patch(`/api/admin/restaurants/${id}`, { data: { expiryBehaviour: "default" } }));

  // Manual payment that extends by a month reactivates
  await json(await admin.post(`/api/admin/restaurants/${id}/payments`, { data: { amount: 499, method: "UPI", paidAt: new Date().toISOString(), extendMonths: 1 } }));
  await page.reload();
  await expect(page.getByText("Hot Coffee").first()).toBeVisible();
  const ctx = await anon();
  expect((await ctx.get(`/${slug}`)).status()).toBe(200);
});
