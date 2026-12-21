import { expect, test } from "@playwright/test";
import { ADMIN, anon, uiLogin } from "./helpers";

test("health check reports a connected database", async () => {
  const ctx = await anon();
  const res = await ctx.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ status: "ok", database: "connected" });
});

test("protected areas require sign-in", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  const ctx = await anon();
  expect((await ctx.get("/api/admin/stats")).status()).toBe(401);
  expect((await ctx.get("/api/dashboard/items")).status()).toBe(401);
});

test("one-time super admin bootstrap rejects a wrong token, then works once", async ({ page }) => {
  await page.goto("/setup");
  await page.getByLabel("Setup token").fill("wrong-token-value");
  await page.getByLabel("Your name").fill(ADMIN.name);
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await page.getByLabel("Confirm password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Create super admin" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Invalid setup token" })).toBeVisible();

  await page.getByLabel("Setup token").fill("e2e-setup-token-0123456789");
  await page.getByRole("button", { name: "Create super admin" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Platform overview" })).toBeVisible();

  // Setup is closed now.
  const ctx = await anon();
  const res = await ctx.post("/api/auth/setup", { data: { setupToken: "e2e-setup-token-0123456789", name: "Second Admin", email: "x@e2e.test", password: "Another12345" } });
  expect(res.status()).toBe(409);
  const pageRes = await ctx.get("/setup");
  expect(pageRes.status()).toBe(404);
});

test("super admin can securely log in; wrong password is rejected", async ({ page }) => {
  await uiLogin(page, ADMIN.email, "WrongPassword123");
  await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password" })).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === "skqr_session")!;
  expect(session.httpOnly).toBe(true);
  expect(session.sameSite).toBe("Lax");
});
