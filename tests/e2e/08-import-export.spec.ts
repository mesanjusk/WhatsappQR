import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { OWNER_B, apiAs, json } from "./helpers";

const HEADER = ["Category", "Subcategory", "Item Name", "Description", "Food Type", "Price", "Half Price", "Full Price", "Available", "Hindi Name", "Marathi Name"];

async function xlsx(rows: (string | number)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Menu");
  ws.addRow(HEADER);
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const upload = (buffer: Buffer, name = "menu.xlsx", mode = "upsert") => ({
  file: { name, mimeType: name.endsWith(".csv") ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer },
  mode,
});

test("Excel import previews, validates, detects duplicates and imports; export round-trips", async () => {
  const api = await apiAs(OWNER_B.email, OWNER_B.password);
  const tpl = await api.get("/api/dashboard/import/template");
  expect(tpl.status()).toBe(200);
  expect(tpl.headers()["content-type"]).toContain("spreadsheetml");

  const file = await xlsx([
    ["Beverages", "Hot", "Masala Chai", "Kadak chai", "Veg", 30, "", "", "Yes", "मसाला चाय", "मसाला चहा"],
    ["Beverages", "Cold", "Cold Coffee", "", "Veg", 120, "", "", "Yes", "", ""],
    ["Snacks", "", "Vada Pav", "", "Veg", "", 20, 35, "Yes", "", ""],
    ["Snacks", "", "Vada Pav", "", "Veg", 25, "", "", "Yes", "", ""], // duplicate in file
    ["Snacks", "", "Egg Puff", "", "Egg", -10, "", "", "Yes", "", ""], // negative price
    ["", "", "No Category", "", "Veg", 10, "", "", "Yes", "", ""], // missing category
  ]);
  const preview = await json<{ summary: { total: number; create: number; errors: number }; rows: { row: number; action: string; messages: string[] }[] }>(
    await api.post("/api/dashboard/import/preview", { multipart: upload(file) }),
  );
  expect(preview.summary).toMatchObject({ create: 3, errors: 3 });
  expect(preview.rows.find((r) => r.row === 5)!.messages.join()).toContain("Duplicate");

  // Preview writes nothing
  const existing = (await json<{ items: { name: string }[] }>(await api.get("/api/dashboard/items"))).items.map((i) => i.name);
  expect(existing).not.toContain("Masala Chai");

  const commit = await json<{ summary: { create: number }; createdCategories: number }>(await api.post("/api/dashboard/import/commit", { multipart: upload(file) }));
  expect(commit.summary.create).toBe(3);
  const { items } = await json<{ items: { name: string; price: number; variants: { name: string; price: number }[]; translations: { hi?: { name?: string } } }[] }>(await api.get("/api/dashboard/items"));
  expect(items.map((i) => i.name).sort()).toEqual([...existing, "Cold Coffee", "Masala Chai", "Vada Pav"].sort());
  expect(items.find((i) => i.name === "Vada Pav")!.variants.map((v) => [v.name, v.price])).toEqual([["Half", 20], ["Full", 35]]);
  expect(items.find((i) => i.name === "Masala Chai")!.translations.hi?.name).toBe("मसाला चाय");

  // Re-import: existing items are updated, not duplicated (CSV)
  const csv = Buffer.from(`${HEADER.join(",")}\nBeverages,Hot,Masala Chai,Kadak chai,Veg,35,,,Yes,,\n`);
  const again = await json<{ summary: { update: number; create: number } }>(await api.post("/api/dashboard/import/commit", { multipart: upload(csv, "menu.csv") }));
  expect(again.summary).toMatchObject({ update: 1, create: 0 });
  const after = await json<{ items: { name: string; price: number }[] }>(await api.get("/api/dashboard/items"));
  expect(after.items).toHaveLength(existing.length + 3);
  expect(after.items.find((i) => i.name === "Masala Chai")!.price).toBe(35);

  // Bad files
  expect((await api.post("/api/dashboard/import/preview", { multipart: upload(Buffer.from("not a zip"), "menu.xlsx") })).status()).toBe(400);
  expect((await api.post("/api/dashboard/import/preview", { multipart: upload(Buffer.from("x"), "menu.exe") })).status()).toBe(400);

  // Export
  const exp = await api.get("/api/dashboard/export/menu");
  expect(exp.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await exp.body()) as unknown as ArrayBuffer);
  const names = wb.worksheets[0].getColumn(3).values.slice(2);
  expect(names).toEqual(expect.arrayContaining(["Masala Chai", "Cold Coffee", "Vada Pav"]));

  const backup = await api.get("/api/dashboard/export/backup");
  expect(backup.status()).toBe(200);
  const data = JSON.parse((await backup.body()).toString());
  expect(data.restaurant.slug).toBe("cafe-mahi");
  expect(JSON.stringify(data)).not.toMatch(/passwordHash|tokenHash/);
  expect(JSON.stringify(data)).not.toContain("Paneer Tikka"); // other tenant's data never leaks
});
