import { expect, test } from "@playwright/test";

test("public menu: floating Menu button jumps to a category, categories collapse, no sideways scrolling", async ({ page }) => {
  await page.goto("/cafe-mahi");
  await expect(page.getByText("Pure Veg").or(page.getByText(/\d+ dishes/)).first()).toBeVisible();
  await page.getByRole("button", { name: "Browse menu" }).click();
  const sheet = page.getByRole("dialog", { name: "Browse menu" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: /^Snacks/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("heading", { name: /Snacks/ })).toBeInViewport();

  const header = page.getByRole("button", { name: /Snacks/ }).filter({ has: page.getByRole("heading") });
  await expect(header).toHaveAttribute("aria-expanded", "true");
  await header.click();
  await expect(header).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("dish").filter({ hasText: "Vada Pav" })).toHaveCount(0);
  await header.click();
  await expect(page.getByTestId("dish").filter({ hasText: "Vada Pav" })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});
