import { expect, test } from "@playwright/test";
import { ADMIN, OWNER_A, OWNER_B, apiAs, json, uiLogin } from "./helpers";

test("photo library: admin uploads a photo, a restaurant picks it for a dish, imports fill missing photos", async ({ page, browser }) => {
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 96, height: 96, channels: 3, background: "#e67e22" } }).jpeg().toBuffer();

  // Admin adds a photo named after a dish.
  await uiLogin(page, ADMIN.email, ADMIN.password);
  await page.goto("/admin/photo-library");
  await page.getByTestId("library-files").setInputFiles({ name: "e2e-library-samosa.jpg", mimeType: "image/jpeg", buffer: jpg });
  const grid = page.getByTestId("library-grid");
  await expect(grid).toContainText("e2e library samosa");
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  const { photos } = await json<{ photos: { id: string; image: { url: string } }[] }>(await admin.get("/api/admin/photo-library?q=library samosa"));
  expect(photos).toHaveLength(1);
  const libUrl = photos[0].image.url;

  // A restaurant owner chooses it for a dish.
  const ctx = await browser.newContext();
  const owner = await ctx.newPage();
  await uiLogin(owner, OWNER_A.phone, OWNER_A.password);
  await owner.goto("/dashboard/menu");
  await owner.getByRole("button", { name: "Edit Paneer Tikka" }).click();
  await owner.getByRole("button", { name: "Choose from photo library" }).click();
  const picker = owner.getByRole("dialog", { name: "Photo library" });
  await picker.getByPlaceholder("Search dish name…").fill("library samosa");
  await picker.getByTestId("library-picker").getByRole("button").first().click();
  await expect(picker).toBeHidden();
  await owner.getByRole("button", { name: "Save dish" }).click();
  await expect(owner.getByRole("button", { name: "Save dish" })).toBeHidden();
  const apiA = await apiAs(OWNER_A.phone, OWNER_A.password);
  const { items } = await json<{ items: { name: string; image: { url: string } | null }[] }>(await apiA.get("/api/dashboard/items"));
  expect(items.find((i) => i.name === "Paneer Tikka")!.image?.url).toBe(libUrl);
  await ctx.close();

  // Another restaurant's import of the same dish name gets the photo, unless switched off.
  const apiB = await apiAs(OWNER_B.phone, OWNER_B.password);
  const rows = [{ r: 2, v: { category: "Lib Snacks", name: "E2E Library Samosa", price: "25", foodType: "Veg" } }];
  const on = await json<{ photos: { library: number } }>(await apiB.post("/api/dashboard/import/preview", { data: { rows, mode: "add" } }));
  expect(on.photos.library).toBe(1);
  const off = await json<{ photos: { library: number } }>(await apiB.post("/api/dashboard/import/preview", { data: { rows, mode: "add", useLibrary: false } }));
  expect(off.photos.library).toBe(0);

  // Restaurants can search the library but not change it.
  const list = await json<{ total: number }>(await apiB.get("/api/dashboard/photo-library?q=samosa"));
  expect(list.total).toBeGreaterThan(0);
  expect((await apiB.delete(`/api/admin/photo-library/${photos[0].id}`)).status()).toBe(403);

  await json(await admin.delete(`/api/admin/photo-library/${photos[0].id}`));
});

test("import warns when photos would be skipped and switches to updating existing dishes", async ({ page }) => {
  const sharp = (await import("sharp")).default;
  const jpg = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#8e44ad" } }).jpeg().toBuffer();
  const api = await apiAs(OWNER_B.phone, OWNER_B.password);
  const first = await json<{ importId: string }>(await api.post("/api/dashboard/import/commit", {
    data: { rows: [{ r: 2, v: { category: "Warn Snacks", name: "Warn Dhokla", price: "40", foodType: "Veg" } }], mode: "add", key: `warn-${Date.now()}`, fileName: "warn.csv" },
  }));

  await uiLogin(page, OWNER_B.phone, OWNER_B.password);
  await page.goto("/dashboard/manage");
  await page.getByRole("button", { name: "Import Menu" }).click();
  const wizard = page.getByTestId("import-wizard");
  await wizard.getByTestId("import-file").setInputFiles([
    { name: "warn.csv", mimeType: "text/csv", buffer: Buffer.from("Category,Item Name,Price,Food Type,Image URL\nWarn Snacks,Warn Dhokla,40,Veg,dhokla.jpg") },
    { name: "dhokla.jpg", mimeType: "image/jpeg", buffer: jpg },
  ]);
  await wizard.getByRole("button", { name: "Preview", exact: true }).click();
  const warning = wizard.getByTestId("photos-skipped");
  await expect(warning).toContainText("1 photo(s) will be skipped");
  await warning.getByRole("button", { name: "Switch to Update existing dishes" }).click();
  await expect(wizard.getByTestId("import-mode")).toHaveValue("update");
  await expect(warning).toBeHidden();
  await expect(wizard.getByTestId("import-photos")).toContainText("1 of 1 photo file(s) chosen");

  await json(await api.post(`/api/dashboard/import/history/${first.importId}/undo`));
});
