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

  // "View as guest" switches back to the normal dish details.
  await p.getByRole("button", { name: "View as guest" }).click();
  await card.getByRole("heading", { name: "Paneer Tikka" }).click();
  await expect(p.getByRole("dialog", { name: "Paneer Tikka" })).toBeVisible();
  await ctx.close();

  await json(await owner.patch(`/api/dashboard/items/${tikka._id}`, { data: { price: tikka.price } }));
});
