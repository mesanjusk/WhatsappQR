import { expect, test } from "@playwright/test";

test("public menu: floating Menu button jumps to a category, categories collapse, no sideways scrolling", async ({ page }) => {
  await page.goto("/cafe-mahi");
  // Top bar: logo, restaurant name, WhatsApp and the ⋮ menu (about, call, directions, language).
  await expect(page.getByRole("heading", { name: "Cafe Mahi", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: /About/ }).click();
  await expect(page.getByRole("dialog").getByText(/\d+ dishes/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  // Round category pictures under the search; they shrink to names once scrolled into the dishes.
  const circles = page.getByTestId("category-circles");
  await expect(circles).toBeVisible();
  await expect(circles.locator("img, span.rounded-full").first()).toBeVisible();
  await page.mouse.wheel(0, 900);
  await expect(circles).toHaveAttribute("data-compact", "true");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(circles).not.toHaveAttribute("data-compact", "true");
  // Dish lists are a two-column grid on a phone.
  const columns = await page.getByTestId("dish").first().evaluate((d) => getComputedStyle(d.parentElement!).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(2);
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
