import { expect, test } from "@playwright/test";
import { ADMIN, OWNER_B, apiAs, json, uiLogin } from "./helpers";

const CSV = [
  "Category,Subcategory,Item Name,Price,Food Type,Variant Name,Variant Price",
  "Wizard Snacks,,Samosa,₹25,Veg,,",
  "Wizard Snacks,,Club Sandwich,,Veg,Toasted,170",
  "Wizard Snacks,,Club Sandwich,,Veg,Grilled,180",
  ",,Kachori,30,Veg,,", // missing category: fixed in the preview
  "Wizard Snacks,,Broken Row,abc,Veg,,", // bad price: removed in the preview
  "Wizard Snacks,,Poha,40,,,", // no food type: needs confirmation
].join("\n");

test("4-step import wizard: upload, map, edit preview, confirm, success, history and undo", async ({ page }) => {
  await uiLogin(page, OWNER_B.phone, OWNER_B.password);
  await page.goto("/dashboard/manage");
  await expect(page.getByRole("button", { name: "Import Menu" })).toBeVisible();
  await expect(page.getByTestId("template-menu")).toContainText("Download Sample Template");
  await expect(page.getByTestId("export-menu")).toContainText("Export Menu");

  // Template download works from the menu.
  await page.getByTestId("template-menu").locator("summary").click();
  const dl = page.waitForEvent("download");
  await page.getByRole("link", { name: "Excel (.xlsx)" }).first().click();
  expect((await dl).suggestedFilename()).toBe("sk-qr-menu-template.xlsx");

  await page.getByRole("button", { name: "Import Menu" }).click();
  const wizard = page.getByTestId("import-wizard");
  await expect(wizard.getByTestId("import-restaurant")).toHaveText("Cafe Mahi");
  await wizard.getByTestId("import-file").setInputFiles({ name: "wizard.csv", mimeType: "text/csv", buffer: Buffer.from(CSV) });

  // Step 2: columns were matched automatically.
  await expect(wizard.getByText("6 rows · 7 columns")).toBeVisible();
  await expect(wizard.getByLabel("Item Name *")).toHaveValue("2");
  await wizard.getByRole("button", { name: "Preview" }).click();

  // Step 3: summary, statuses, editing and removing rows.
  const summary = wizard.getByTestId("import-summary");
  await expect(summary.getByText("Invalid rows").locator("..").locator("..")).toContainText("2");
  await expect(wizard.getByTestId("import-row")).toHaveCount(6);
  await wizard.getByLabel("Category, row 5", { exact: true }).fill("Wizard Snacks");
  await wizard.getByRole("button", { name: "Remove row 6" }).click();
  await expect(wizard.getByTestId("import-row")).toHaveCount(5);
  await expect(summary.getByText("Invalid rows").locator("..").locator("..")).toContainText("0");
  await wizard.getByLabel("Filter by status").selectOption("new");
  await expect(wizard.getByTestId("import-row")).toHaveCount(5);
  await wizard.getByLabel("Filter by status").selectOption("");
  await wizard.getByRole("button", { name: "Continue" }).click();

  // Step 4: restaurant name shown; food-type confirmation required.
  await expect(wizard.getByTestId("confirm-restaurant")).toHaveText("Cafe Mahi");
  const go = wizard.getByTestId("import-confirm");
  await expect(go).toBeDisabled();
  await wizard.getByTestId("confirm-food").check();
  await expect(go).toHaveText("Import 4 dish(es)");
  await go.click();

  const result = page.getByRole("dialog", { name: "Import complete" });
  await expect(result).toContainText("4 added");
  await expect(result.getByRole("link", { name: "View imported menu" })).toHaveAttribute("href", "/dashboard/menu");
  await result.getByRole("button", { name: "Import another file" }).click();

  // History shows the import; undo removes it again.
  const history = page.getByTestId("import-history");
  await expect(history).toContainText("wizard.csv");
  await history.getByRole("button", { name: "Undo" }).first().click();
  await page.getByRole("dialog", { name: "Undo this import?" }).getByRole("button", { name: "Undo import" }).click();
  await expect(history).toContainText("Undone");
  const api = await apiAs(OWNER_B.phone, OWNER_B.password);
  const { items } = await json<{ items: { name: string }[] }>(await api.get("/api/dashboard/items"));
  expect(items.map((i) => i.name)).not.toContain("Samosa");
});

test("super admin sees the Menu import tab with the restaurant name", async ({ page }) => {
  await uiLogin(page, ADMIN.email, ADMIN.password);
  await page.goto("/admin/restaurants?q=cafe");
  await page.getByRole("link", { name: /Cafe Mahi|Manage/ }).first().click();
  await page.getByRole("tab", { name: "Menu import" }).click();
  await expect(page.getByTestId("import-history")).toContainText("wizard.csv");
  await page.getByRole("button", { name: "Import Menu" }).click();
  await expect(page.getByTestId("import-restaurant")).toHaveText("Cafe Mahi");
});

test("import with dish photos: photo files chosen with the menu file are saved to the dishes", async ({ page }) => {
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#c0392b" } }).jpeg().toBuffer();
  const csv = ["Category,Item Name,Price,Food Type,Image URL", "Photo Snacks,Photo Samosa,25,Veg,samosa.jpg", "Photo Snacks,Photo Kachori,30,Veg,kachori.jpg"].join("\n");
  await uiLogin(page, OWNER_B.phone, OWNER_B.password);
  await page.goto("/dashboard/manage");
  await page.getByRole("button", { name: "Import Menu" }).click();
  const wizard = page.getByTestId("import-wizard");
  await wizard.getByTestId("import-file").setInputFiles([
    { name: "photos.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
    { name: "Samosa.JPG", mimeType: "image/jpeg", buffer: jpg },
  ]);
  await wizard.getByRole("button", { name: "Preview", exact: true }).click();
  const photos = wizard.getByTestId("import-photos");
  await expect(photos).toContainText("1 of 2 photo file(s) chosen");
  await expect(photos).toContainText("Missing: kachori.jpg");
  await wizard.getByRole("button", { name: "Continue" }).click();
  await wizard.getByTestId("import-confirm").click();
  const result = page.getByTestId("import-result");
  await expect(result).toContainText("2 added");
  await expect(page.getByTestId("result-photos")).toContainText("1 of 2 photos added, 1 could not be saved");

  const api = await apiAs(OWNER_B.phone, OWNER_B.password);
  const { items } = await json<{ items: { name: string; image: { url: string } | null }[] }>(await api.get("/api/dashboard/items"));
  const samosa = items.find((i) => i.name === "Photo Samosa")!;
  expect(samosa.image?.url).toMatch(/^\/api\/media\/[a-f\d]{24}$/);
  expect(items.find((i) => i.name === "Photo Kachori")!.image).toBeNull();
  const img = await api.get(samosa.image!.url);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toBe("image/webp");

  // Clean up so other tests see the same menu.
  const { imports } = await json<{ imports: { id: string }[] }>(await api.get("/api/dashboard/import/history"));
  await json(await api.post(`/api/dashboard/import/history/${imports[0].id}/undo`));
});

test("import with a zip of photos: names match without the extension", async ({ page }) => {
  const sharp = (await import("sharp")).default;
  const { zipSync } = await import("fflate");
  const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#27ae60" } }).png().toBuffer();
  const csv = ["Category,Item Name,Price,Food Type,Image URL", "Zip Snacks,Zip Dhokla,40,Veg,dhokla.jpg", "Zip Snacks,Zip Vada,30,Veg,vada.jpg"].join("\n");
  const zip = Buffer.from(zipSync({ "AI photos/Dhokla.png": new Uint8Array(png), "AI photos/vada.png": new Uint8Array(png), "AI photos/notes.txt": new Uint8Array([1]) }));
  await uiLogin(page, OWNER_B.phone, OWNER_B.password);
  await page.goto("/dashboard/manage");
  await page.getByRole("button", { name: "Import Menu" }).click();
  const wizard = page.getByTestId("import-wizard");
  await expect(wizard.getByTestId("photo-limits")).toContainText("Photos don't count towards the 10 MB");
  await wizard.getByTestId("import-file").setInputFiles([
    { name: "zip.csv", mimeType: "text/csv", buffer: Buffer.from(csv) },
    { name: "photos.zip", mimeType: "application/zip", buffer: zip },
  ]);
  await wizard.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(wizard.getByTestId("import-photos")).toContainText("2 of 2 photo file(s) chosen");
  await wizard.getByRole("button", { name: "Continue" }).click();
  await wizard.getByTestId("import-confirm").click();
  await expect(page.getByTestId("import-result")).toContainText("2 added");
  await expect(page.getByTestId("result-photos")).toContainText("2 of 2 photos added");

  const api = await apiAs(OWNER_B.phone, OWNER_B.password);
  const { items } = await json<{ items: { name: string; image: { url: string } | null }[] }>(await api.get("/api/dashboard/items"));
  for (const n of ["Zip Dhokla", "Zip Vada"]) expect(items.find((i) => i.name === n)!.image?.url).toMatch(/^\/api\/media\/[a-f\d]{24}$/);

  const { imports } = await json<{ imports: { id: string }[] }>(await api.get("/api/dashboard/import/history"));
  await json(await api.post(`/api/dashboard/import/history/${imports[0].id}/undo`));
});
