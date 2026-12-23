import { expect, test } from "@playwright/test";
import { OWNER_A, OWNER_B, apiAs, json, uiLogin } from "./helpers";

type Item = { _id: string; name: string; price: number };

test("owner signed in: tapping a dish on the public menu opens its editor; guests and other owners see the normal menu", async ({ page, browser }) => {
  const owner = await apiAs(OWNER_A.phone, OWNER_A.password);
  const tikka = (await json<{ items: Item[] }>(await owner.get("/api/dashboard/items"))).items.find((i) => i.name === "Paneer Tikka")!;

  // Guest: normal menu, no owner bar, the server says no.
  await page.goto("/vanasthali-nagpur");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("owner-bar")).toHaveCount(0);
  expect(await (await page.request.get("/api/dashboard/menu-access?slug=vanasthali-nagpur")).json()).toEqual({ canEdit: false });

  // Another restaurant's owner: also the normal menu.
  const ctxB = await browser.newContext({ ...test.info().project.use });
  const pb = await ctxB.newPage();
  await uiLogin(pb, OWNER_B.phone, OWNER_B.password);
  await pb.goto("/vanasthali-nagpur");
  await expect(pb.getByRole("heading", { level: 1 })).toBeVisible();
  await pb.waitForTimeout(500);
  await expect(pb.getByTestId("owner-bar")).toHaveCount(0);
  await ctxB.close();

  // The owner: tapping the dish opens the editor; saving changes the menu.
  const ctx = await browser.newContext({ ...test.info().project.use });
  const p = await ctx.newPage();
  await uiLogin(p, OWNER_A.phone, OWNER_A.password);
  await p.goto("/vanasthali-nagpur");
  await expect(p.getByTestId("owner-bar")).toContainText("Owner mode");
  const card = p.getByTestId("dish").filter({ hasText: "Paneer Tikka" });
  await card.getByRole("heading", { name: "Paneer Tikka" }).click();
  const editor = p.getByRole("dialog", { name: "Edit dish" });
  await expect(editor.getByLabel("Dish name *")).toHaveValue("Paneer Tikka");
  await expect(editor.getByLabel("Category *")).toBeVisible();
  await expect(editor.getByLabel("Subcategory (optional)")).toBeVisible();
  await editor.getByRole("tab", { name: "Prices" }).click();
  await editor.getByLabel("Base price (₹)").fill("311");
  await editor.getByRole("button", { name: "Save dish" }).click();
  await expect(editor).toBeHidden();
  await expect(card).toContainText("₹311");

  // Add a new dish from the menu: the top "Add dish" button, and "Add dish to <category>" pre-fills the category.
  await p.getByTestId("owner-bar").getByRole("button", { name: "Add dish" }).click();
  const adder = p.getByRole("dialog", { name: "Add dish" });
  await expect(adder.getByLabel("Dish name *")).toHaveValue("");
  await adder.getByRole("button", { name: "Cancel" }).click();
  await expect(adder).toBeHidden();
  await p.getByRole("button", { name: "Add dish to Starters" }).click();
  await expect(adder.getByLabel("Category *").locator("option:checked")).toHaveText("Starters");
  await adder.getByLabel("Dish name *").fill("Owner Test Kebab");
  await adder.getByRole("tab", { name: "Prices" }).click();
  await adder.getByLabel("Base price (₹)").fill("199");
  await adder.getByRole("button", { name: "Add dish" }).last().click();
  await expect(adder).toBeHidden();
  await expect(p.getByTestId("dish").filter({ hasText: "Owner Test Kebab" })).toContainText("₹199");

  // Hide it: it leaves the guest menu and shows under "Hidden dishes" (owner only); "Show dish" brings it back.
  await p.getByTestId("dish").filter({ hasText: "Owner Test Kebab" }).getByRole("heading").click();
  await editor.getByRole("button", { name: "Hide dish" }).click();
  await expect(editor).toBeHidden();
  await expect(p.getByTestId("dish").filter({ hasText: "Owner Test Kebab" })).toHaveCount(0);
  const hiddenList = p.getByTestId("hidden-dishes");
  await expect(hiddenList).toContainText("Owner Test Kebab");
  const anon = await browser.newContext({ ...test.info().project.use });
  const guest = await anon.newPage();
  await guest.goto("/vanasthali-nagpur");
  await expect(guest.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(guest.getByText("Owner Test Kebab")).toHaveCount(0);
  await anon.close();
  await hiddenList.getByRole("button", { name: /Owner Test Kebab/ }).click();
  await expect(editor.getByText("Hidden from guests")).toBeVisible();
  await editor.getByRole("button", { name: "Show dish" }).click();
  await expect(editor).toBeHidden();
  await expect(p.getByTestId("dish").filter({ hasText: "Owner Test Kebab" })).toBeVisible();
  await expect(p.getByTestId("hidden-dishes")).toHaveCount(0);

  // Delete it from the menu: the bin button asks first; "Keep it" cancels, "Yes, delete" removes it.
  const kebab = p.getByTestId("dish").filter({ hasText: "Owner Test Kebab" });
  await kebab.getByRole("heading", { name: "Owner Test Kebab" }).click();
  await editor.getByRole("button", { name: "Delete dish" }).click();
  await expect(editor.getByTestId("delete-confirm")).toContainText("Owner Test Kebab");
  await editor.getByRole("button", { name: "Keep it" }).click();
  await expect(editor.getByTestId("delete-confirm")).toHaveCount(0);
  await editor.getByRole("button", { name: "Delete dish" }).click();
  await editor.getByRole("button", { name: "Yes, delete" }).click();
  await expect(editor).toBeHidden();
  await expect(kebab).toHaveCount(0);

  // Edit a category: rename it, hide it (it moves to "Hidden categories"), show it again, rename back.
  await p.getByRole("button", { name: "Edit category Starters" }).click();
  const catEd = p.getByRole("dialog", { name: "Edit category" });
  await catEd.getByLabel("Category name *").fill("Owner Starters");
  await catEd.getByRole("button", { name: "Save" }).click();
  await expect(catEd).toBeHidden();
  await expect(p.getByRole("heading", { level: 2, name: /Owner Starters/ })).toBeVisible();
  await p.getByRole("button", { name: "Edit category Owner Starters" }).click();
  await catEd.getByRole("switch", { name: "Visible on menu" }).click();
  await catEd.getByRole("button", { name: "Save" }).click();
  await expect(catEd).toBeHidden();
  await expect(p.getByRole("heading", { level: 2, name: /Owner Starters/ })).toHaveCount(0);
  await p.getByTestId("hidden-categories").getByRole("button", { name: /Owner Starters/ }).click();
  await catEd.getByRole("switch", { name: "Visible on menu" }).click();
  await catEd.getByLabel("Category name *").fill("Starters");
  await catEd.getByRole("button", { name: "Save" }).click();
  await expect(catEd).toBeHidden();
  await expect(p.getByRole("heading", { level: 2, name: /^Starters/ })).toBeVisible();
  await expect(p.getByTestId("hidden-categories")).toHaveCount(0);

  // Edit a subcategory name.
  await p.getByRole("button", { name: "Edit subcategory Paneer Starters" }).click();
  const subEd = p.getByRole("dialog", { name: "Edit subcategory" });
  await subEd.getByLabel("Subcategory name *").fill("Paneer Specials");
  await subEd.getByRole("button", { name: "Save" }).click();
  await expect(subEd).toBeHidden();
  await expect(p.getByRole("button", { name: "Edit subcategory Paneer Specials" })).toBeVisible();
  await p.getByRole("button", { name: "Edit subcategory Paneer Specials" }).click();
  await subEd.getByLabel("Subcategory name *").fill("Paneer Starters");
  await subEd.getByRole("button", { name: "Save" }).click();
  await expect(subEd).toBeHidden();

  // "View as guest" switches back to the normal dish details.
  await p.getByRole("button", { name: "View as guest" }).click();
  await card.getByRole("heading", { name: "Paneer Tikka" }).click();
  await expect(p.getByRole("dialog", { name: "Paneer Tikka" })).toBeVisible();
  await p.getByRole("button", { name: "Close" }).click();
  await expect(p.getByRole("button", { name: /^Add dish to/ })).toHaveCount(0);
  await expect(p.getByRole("button", { name: /^Edit category/ })).toHaveCount(0);
  await ctx.close();

  await json(await owner.patch(`/api/dashboard/items/${tikka._id}`, { data: { price: tikka.price } }));
  expect((await json<{ items: Item[] }>(await owner.get("/api/dashboard/items"))).items.some((i) => i.name === "Owner Test Kebab")).toBe(false);
});
