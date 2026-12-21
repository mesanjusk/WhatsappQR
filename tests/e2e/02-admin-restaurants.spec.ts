import { expect, test } from "@playwright/test";
import { ADMIN, OWNER_A, OWNER_B, anon, apiAs, json, uiLogin } from "./helpers";

test("super admin creates restaurant A in the UI and the owner accepts the invitation", async ({ page, browser }) => {
  await uiLogin(page, ADMIN.email, ADMIN.password);
  await page.goto("/admin/restaurants");
  await page.getByRole("button", { name: "Add restaurant" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Restaurant name *", { exact: true }).fill("Vanasthali Family Restaurant");
  await dialog.getByLabel("Owner name", { exact: true }).fill("Ramesh Patil");
  await dialog.getByLabel("Mobile number", { exact: true }).fill("+91 98765 43210");
  await dialog.getByLabel("WhatsApp number", { exact: true }).fill("9876543210");
  await dialog.getByLabel("City", { exact: true }).fill("Nagpur");
  await dialog.getByLabel("Menu link (slug)", { exact: true }).fill("vanasthali");
  await dialog.getByLabel("Owner login email", { exact: true }).fill(OWNER_A.email);
  await dialog.getByRole("button", { name: "Create restaurant" }).click();
  await expect(page.getByText("Owner invitation created")).toBeVisible();
  const link = await page.locator("dialog[open] code").textContent();
  expect(link).toContain("/accept-invite?token=");

  const ownerCtx = await browser.newContext();
  const ownerPage = await ownerCtx.newPage();
  await ownerPage.goto(link!);
  await expect(ownerPage.getByText("Join Vanasthali Family Restaurant")).toBeVisible();
  await ownerPage.getByLabel("Create password", { exact: true }).fill(OWNER_A.password);
  await ownerPage.getByLabel("Confirm password", { exact: true }).fill(OWNER_A.password);
  await ownerPage.getByRole("button", { name: "Activate account" }).click();
  await expect(ownerPage).toHaveURL(/\/dashboard$/);
  await expect(ownerPage.getByRole("heading", { name: /Welcome/ })).toBeVisible();

  // The invitation link is single-use.
  const ctx = await anon();
  const again = await ctx.post("/api/auth/accept-invite", { data: { token: new URL(link!).searchParams.get("token"), password: "SomethingElse123" } });
  expect(again.status()).toBe(400);
  await ownerCtx.close();
});

test("super admin creates restaurant B via the API; owner B activates", async () => {
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  const created = await json<{ id: string; slug: string; invite: { link: string } }>(
    await admin.post("/api/admin/restaurants", { data: { name: "Cafe Mahi", city: "Pune", ownerEmail: OWNER_B.email, ownerName: "Mahi" } }),
  );
  expect(created.slug).toBe("cafe-mahi");
  const token = new URL(created.invite.link).searchParams.get("token");
  const ctx = await anon();
  await json(await ctx.post("/api/auth/accept-invite", { data: { token, password: OWNER_B.password } }));
  await apiAs(OWNER_B.email, OWNER_B.password);
});

test("reserved and duplicate slugs are rejected; search, filter and pagination work", async () => {
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  for (const slug of ["admin", "dashboard", "login", "api"]) {
    const r = await admin.post("/api/admin/restaurants", { data: { name: "Bad", slug } });
    expect(r.status(), slug).toBe(400);
  }
  expect((await admin.post("/api/admin/restaurants", { data: { name: "Dup", slug: "vanasthali" } })).status()).toBe(409);
  const auto = await json<{ slug: string }>(await admin.post("/api/admin/restaurants", { data: { name: "Admin" } }));
  expect(auto.slug).toBe("admin-menu");

  const search = await json<{ total: number; items: { name: string }[] }>(await admin.get("/api/admin/restaurants?q=nagpur"));
  expect(search.items.map((i) => i.name)).toEqual(["Vanasthali Family Restaurant"]);
  const paged = await json<{ total: number; items: unknown[] }>(await admin.get("/api/admin/restaurants?limit=1&page=2&sort=name&dir=asc"));
  expect(paged.total).toBe(3);
  expect(paged.items).toHaveLength(1);
  const trial = await json<{ total: number }>(await admin.get("/api/admin/restaurants?subscription=trial"));
  expect(trial.total).toBe(3);
});
