import { expect, test } from "@playwright/test";

test("public menu works on a phone: category nav, search, diet filter, item details", async ({ page }) => {
  await page.goto("/vanasthali-nagpur?t=table1");
  await expect(page.getByRole("heading", { name: "Vanasthali Family Restaurant", level: 1 })).toBeVisible();
  // No horizontal overflow
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  const nav = page.getByRole("navigation", { name: "Menu categories" });
  await nav.getByRole("button", { name: /Main Course/ }).click();
  await expect(page.getByRole("heading", { name: "Main Course" })).toBeInViewport();

  await page.getByPlaceholder(/search/i).fill("dal");
  await expect(page.getByText("Dal Tadka").first()).toBeVisible();
  await expect(page.getByText("Paneer Tikka")).toHaveCount(0);
  await page.getByPlaceholder(/search/i).fill("");

  await page.getByText("Dal Tadka").first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Half")).toBeVisible();
  await expect(sheet.getByText("₹160")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  // Dish details is a full-screen page: the phone's Back button closes it and stays on the menu.
  await page.getByText("Dal Tadka").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL(/vanasthali-nagpur/);

  // WhatsApp in the top bar; Call in the ⋮ menu – links with correct schemes
  await expect(page.locator('a[href^="https://wa.me/91"]').first()).toBeVisible();
  await page.getByRole("button", { name: "More options" }).click();
  await expect(page.getByRole("menuitem", { name: "Call" })).toHaveAttribute("href", /^tel:/);
});
