import { expect, test } from "@playwright/test";
import { OWNER_B, apiAs, json, uiLogin } from "./helpers";

test("import wizard works on a phone: cards instead of a table and no sideways scrolling", async ({ page }) => {
  await uiLogin(page, OWNER_B.phone, OWNER_B.password);
  await page.goto("/dashboard/manage");
  await page.getByRole("button", { name: "Import Menu" }).click();
  await expect(page.getByText("Tap to choose your menu file")).toBeVisible();
  const csv = "Item,Section,Rate,Veg/Non-Veg\nMobile Tea,Phone Drinks,20,Veg\nMobile Coffee,Phone Drinks,40,Veg\n";
  await page.getByTestId("import-file").setInputFiles({ name: "phone.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByTestId("import-wizard").getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByTestId("import-row")).toHaveCount(2);
  await expect(page.getByTestId("import-wizard").locator("table")).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByTestId("import-confirm").click();
  await expect(page.getByRole("dialog", { name: "Import complete" })).toContainText("2 added");

  // Clean up through the API so other tests see the same menu.
  const api = await apiAs(OWNER_B.phone, OWNER_B.password);
  const { imports } = await json<{ imports: { id: string; fileName: string }[] }>(await api.get("/api/dashboard/import/history"));
  expect(imports[0].fileName).toBe("phone.csv");
  await json(await api.post(`/api/dashboard/import/history/${imports[0].id}/undo`));
});
