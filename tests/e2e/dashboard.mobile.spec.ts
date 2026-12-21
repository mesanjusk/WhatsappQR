import { expect, test, type Page } from "@playwright/test";
import { ADMIN, OWNER_A, uiLogin } from "./helpers";

async function noSideScroll(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  const viewport = page.viewportSize()!.width;
  expect(width, `${path} scrolls sideways`).toBeLessThanOrEqual(viewport);
}

test("restaurant dashboard is phone-first: bottom tabs, More sheet, no sideways scrolling", async ({ page }) => {
  await uiLogin(page, OWNER_A.phone, OWNER_A.password);
  const tabs = page.getByRole("navigation", { name: "Quick navigation" });
  await expect(tabs).toBeVisible();
  await tabs.getByRole("link", { name: "Dishes" }).click();
  await expect(page).toHaveURL(/\/dashboard\/menu/);
  await expect(tabs.getByRole("link", { name: "Dishes" })).toHaveAttribute("aria-current", "page");

  await tabs.getByRole("button", { name: "More pages" }).click();
  const sheet = page.getByRole("dialog", { name: "All pages" });
  await sheet.getByRole("link", { name: "WhatsApp Ordering" }).click();
  await expect(page).toHaveURL(/\/dashboard\/ordering/);
  await expect(sheet).toBeHidden();

  for (const p of ["", "/manage", "/categories", "/subcategories", "/menu", "/specials", "/qr", "/ordering", "/appearance", "/analytics", "/profile", "/staff", "/subscription", "/settings"]) {
    await noSideScroll(page, `/dashboard${p}`);
  }
});

test("super admin pages fit a phone screen and list restaurants as cards", async ({ page }) => {
  await uiLogin(page, ADMIN.email, ADMIN.password);
  for (const p of ["", "/restaurants", "/subscriptions", "/analytics", "/settings"]) await noSideScroll(page, `/admin${p}`);
  await page.goto("/admin/restaurants");
  await expect(page.locator("table")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Manage" }).first()).toBeVisible();
});
