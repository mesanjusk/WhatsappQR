import { expect, test } from "@playwright/test";
import { OWNER_A, apiAs, json, uiLogin } from "./helpers";

test("owner adds categories, subcategories and dishes (with variants), edits and deletes", async ({ page }) => {
  await uiLogin(page, OWNER_A.phone, OWNER_A.password);
  await expect(page).toHaveURL(/\/dashboard$/);

  // Categories
  await page.goto("/dashboard/categories");
  for (const name of ["Starters", "Main Course"]) {
    await page.getByRole("button", { name: /Add (first )?category/ }).first().click();
    await page.getByLabel("Category name *", { exact: true }).fill(name);
    await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }

  // Subcategory under Starters
  await page.goto("/dashboard/subcategories");
  await page.getByRole("button", { name: "Add subcategory" }).click();
  await page.getByRole("dialog").getByLabel("Category", { exact: true }).selectOption({ label: "Starters" });
  await page.getByLabel("Subcategory name *", { exact: true }).fill("Paneer Starters");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Paneer Starters")).toBeVisible();

  // Dish with single price
  await page.goto("/dashboard/menu");
  await page.getByRole("button", { name: "Add dish" }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Dish name *", { exact: true }).fill("Paneer Tikka");
  await dialog.getByLabel("Category *", { exact: true }).selectOption({ label: "Starters" });
  await dialog.getByLabel("Subcategory (optional)", { exact: true }).selectOption({ label: "Paneer Starters" });
  await dialog.getByRole("tab", { name: "Prices" }).click();
  await dialog.getByLabel("Base price (₹)", { exact: true }).fill("260");
  await dialog.getByRole("button", { name: "Save dish" }).click();
  await expect(page.getByText("Paneer Tikka")).toBeVisible();

  // Dish with Half/Full variants
  await page.getByRole("button", { name: "Add dish" }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Dish name *", { exact: true }).fill("Dal Tadka");
  await dialog.getByLabel("Category *", { exact: true }).selectOption({ label: "Main Course" });
  await dialog.getByRole("tab", { name: "Prices" }).click();
  await dialog.getByLabel("Variant preset", { exact: true }).selectOption("Half / Full");
  const priceInputs = dialog.locator('input[type="number"]');
  // [base, discount, half price, half offer, full price, full offer]
  await priceInputs.nth(2).fill("100");
  await priceInputs.nth(4).fill("160");
  await dialog.getByRole("button", { name: "Save dish" }).click();
  await expect(page.getByText("Half ₹100 · Full ₹160")).toBeVisible();

  // Third dish, then delete it
  await page.getByRole("button", { name: "Add dish" }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Dish name *", { exact: true }).fill("Temporary Dish");
  await dialog.getByRole("tab", { name: "Prices" }).click();
  await dialog.getByLabel("Base price (₹)", { exact: true }).fill("10");
  await dialog.getByRole("button", { name: "Save dish" }).click();
  await expect(page.getByText("Temporary Dish")).toBeVisible();
  await page.getByRole("button", { name: "Delete Temporary Dish" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Temporary Dish")).toHaveCount(0);

  // Edit price
  await page.getByRole("button", { name: "Edit Paneer Tikka" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Prices" }).click();
  await dialog.getByLabel("Base price (₹)", { exact: true }).fill("280");
  await dialog.getByRole("button", { name: "Save dish" }).click();
  await expect(page.getByText("₹280")).toBeVisible();

  const api = await apiAs(OWNER_A.phone, OWNER_A.password);
  const { items } = await json<{ items: { name: string; price: number; variants: { name: string; price: number }[] }[] }>(await api.get("/api/dashboard/items"));
  expect(items.map((i) => i.name).sort()).toEqual(["Dal Tadka", "Paneer Tikka"]);
  expect(items.find((i) => i.name === "Paneer Tikka")!.price).toBe(280);
  expect(items.find((i) => i.name === "Dal Tadka")!.variants).toEqual([
    { name: "Half", price: 100, discountPrice: null },
    { name: "Full", price: 160, discountPrice: null },
  ]);
});

test("prices are validated server-side (no negatives, discount below price)", async () => {
  const api = await apiAs(OWNER_A.phone, OWNER_A.password);
  const { items: cats } = await json<{ items: { _id: string }[] }>(await api.get("/api/dashboard/categories"));
  const base = { name: "Bad", categoryId: cats[0]._id };
  expect((await api.post("/api/dashboard/items", { data: { ...base, price: -5 } })).status()).toBe(400);
  expect((await api.post("/api/dashboard/items", { data: { ...base, price: 10, variants: [{ name: "Half", price: -1 }] } })).status()).toBe(400);
  expect((await api.post("/api/dashboard/items", { data: { ...base, price: 100, discountPrice: 150 } })).status()).toBe(400);
  const { items } = await json<{ items: { _id: string; name: string }[] }>(await api.get("/api/dashboard/items"));
  const tikka = items.find((i) => i.name === "Paneer Tikka")!;
  expect((await api.patch(`/api/dashboard/items/${tikka._id}`, { data: { price: -1 } })).status()).toBe(400);
  // Unlimited custom variant names
  const r = await api.post("/api/dashboard/items", { data: { ...base, name: "Lassi", price: 0, variants: ["250 ml", "500 ml", "1 litre", "Family jug"].map((name, i) => ({ name, price: 40 + i * 30 })) } });
  expect(r.status()).toBe(200);
  // Category with dependents cannot be deleted without choosing a strategy
  const del = await api.delete(`/api/dashboard/categories/${cats[0]._id}`);
  expect(del.status()).toBe(409);
});
