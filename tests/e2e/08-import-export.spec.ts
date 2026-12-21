import { expect, test, type APIRequestContext } from "@playwright/test";
import ExcelJS from "exceljs";
import { ADMIN, OWNER_A, OWNER_B, apiAs, json } from "./helpers";
import { applyMapping, type FieldKey, type RawRow } from "../../src/lib/menu-import/fields";

const HEADER = ["Category", "Subcategory", "Item Name", "Description", "Price", "Food Type", "Variant Name", "Variant Price", "Available", "Hindi Name", "Marathi Name"];
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

async function xlsx(rows: (string | number)[][], header = HEADER) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Menu Items");
  ws.addRow(header);
  rows.forEach((r) => ws.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const files = (...list: { name: string; buffer: Buffer }[]) => ({
  multipart: Object.fromEntries(list.map((f, i) => [i ? `files${i}` : "files", { name: f.name, mimeType: f.name.endsWith(".xlsx") ? XLSX : "application/octet-stream", buffer: f.buffer }])),
});
interface Parsed { fileName: string; headers: string[]; rows: string[][]; firstRow: number; mapping: Record<FieldKey, number>; categories: unknown[]; subcategories: unknown[]; restaurant: string }
interface Preview { restaurant: string; summary: Record<string, number>; rows: { r: number; status: string; errors: string[]; warnings: string[] }[]; limitError: string | null }
interface Result { importId: string; replayed?: boolean; status: string; totals: Record<string, number> }

async function parse(api: APIRequestContext, base: string, name: string, buffer: Buffer) {
  const p = await json<Parsed>(await api.post(`${base}/parse`, files({ name, buffer })));
  return { p, rows: applyMapping(p.rows, p.mapping, p.firstRow) as RawRow[] };
}
const input = (p: Parsed, rows: RawRow[], mode = "add") => ({ rows, categories: p.categories, subcategories: p.subcategories, mode, fileName: p.fileName });
const itemsOf = async (api: APIRequestContext) => (await json<{ items: { name: string; price: number; variants: { name: string; price: number }[]; translations: { hi?: { name?: string } } }[] }>(await api.get("/api/dashboard/items"))).items;
let seq = 0;
const key = () => `e2e-import-${Date.now()}-${seq++}`;

test("bulk import: parse, map, preview, import, replay, update, undo, history and export round-trip", async () => {
  const api = await apiAs(OWNER_B.phone, OWNER_B.password);
  const B = "/api/dashboard/import";

  // Templates in three formats; the Excel one has the four sheets.
  const tpl = await api.get(`${B}/template?format=xlsx`);
  expect(tpl.status()).toBe(200);
  const twb = new ExcelJS.Workbook();
  await twb.xlsx.load((await tpl.body()) as unknown as ArrayBuffer);
  expect(twb.worksheets.map((w) => w.name)).toEqual(["Menu Items", "Categories", "Subcategories", "Instructions"]);
  expect((await api.get(`${B}/template?format=csv`)).headers()["content-type"]).toContain("text/csv");
  expect(JSON.parse((await (await api.get(`${B}/template?format=json`)).body()).toString()).format).toBe("skqrmenu-menu");

  const file = await xlsx([
    ["Beverages", "Hot", "Masala Chai", "Kadak chai", "₹30", "Veg", "", "", "Yes", "मसाला चाय", "मसाला चहा"],
    ["Beverages", "Cold", "Cold Coffee", "", "120/-", "Veg", "", "", "Yes", "", ""],
    ["Snacks", "", "Vada Pav", "", "", "Veg", "Regular", 20, "Yes", "", ""],
    ["Snacks", "", "Vada Pav", "", "", "Veg", "Jumbo", 35, "Yes", "", ""],
    ["Snacks", "", "Vada Pav", "", "", "Veg", "Jumbo", 36, "Yes", "", ""], // same variant twice
    ["Snacks", "", "Egg Puff", "", -10, "Egg", "", "", "Yes", "", ""], // negative price
    ["", "", "No Category", "", 10, "Veg", "", "", "Yes", "", ""], // missing category
  ]);
  const { p, rows } = await parse(api, B, "menu.xlsx", file);
  expect(p.restaurant).toBe("Cafe Mahi");
  expect(p.mapping.variantPrice).toBe(7);
  const preview = await json<Preview>(await api.post(`${B}/preview`, { data: input(p, rows) }));
  expect(preview.summary).toMatchObject({ totalRows: 7, toCreate: 3, invalidRows: 2, duplicates: 1 });
  expect(preview.rows.find((r) => r.r === 7)!.errors.join()).toMatch(/price/i);

  // Preview writes nothing
  const existing = (await itemsOf(api)).map((i) => i.name);
  expect(existing).not.toContain("Masala Chai");

  // Commit needs a key; the same key never imports twice.
  expect((await api.post(`${B}/commit`, { data: input(p, rows) })).status()).toBe(400);
  const k = key();
  const first = await json<Result>(await api.post(`${B}/commit`, { data: { ...input(p, rows), key: k } }));
  expect(first.totals).toMatchObject({ created: 3, failed: 3 }) // 2 invalid rows + 1 duplicate row;
  const replay = await json<Result>(await api.post(`${B}/commit`, { data: { ...input(p, rows), key: k } }));
  expect(replay).toMatchObject({ replayed: true, importId: first.importId });
  const items = await itemsOf(api);
  expect(items.map((i) => i.name).sort()).toEqual([...existing, "Cold Coffee", "Masala Chai", "Vada Pav"].sort());
  expect(items.find((i) => i.name === "Vada Pav")!.variants.map((v) => [v.name, v.price])).toEqual([["Regular", 20], ["Jumbo", 35]]);
  expect(items.find((i) => i.name === "Masala Chai")!.translations.hi?.name).toBe("मसाला चाय");

  // Add and update from CSV: existing dishes are updated, not duplicated.
  const csv = Buffer.from(`Category,Subcategory,Item Name,Price,Food Type\nBeverages,Hot,Masala Chai,35,Veg\n`);
  const c = await parse(api, B, "menu.csv", csv);
  const upd = await json<Result>(await api.post(`${B}/commit`, { data: { ...input(c.p, c.rows, "upsert"), key: key() } }));
  expect(upd.totals).toMatchObject({ updated: 1, created: 0 });
  expect((await itemsOf(api)).find((i) => i.name === "Masala Chai")!.price).toBe(35);

  // History, error report, progress and undo.
  const hist = await json<{ canUndo: boolean; imports: { id: string; status: string; mode: string; issues: number }[] }>(await api.get(`${B}/history`));
  expect(hist.canUndo).toBe(true);
  expect(hist.imports.slice(0, 2).map((i) => i.mode)).toEqual(["upsert", "add"]);
  const report = (await (await api.get(`${B}/history/${first.importId}/errors`)).body()).toString();
  expect(report).toContain("No Category");
  expect(await json(await api.get(`${B}/progress?key=${k}`))).toMatchObject({ found: true, status: "completed" });
  const undo = await json<{ restored: number }>(await api.post(`${B}/history/${upd.importId}/undo`));
  expect(undo.restored).toBe(1);
  expect((await itemsOf(api)).find((i) => i.name === "Masala Chai")!.price).toBe(30);
  expect((await api.post(`${B}/history/${upd.importId}/undo`)).status()).toBe(409);

  // Bad files are refused.
  expect((await api.post(`${B}/parse`, files({ name: "menu.xlsx", buffer: Buffer.from("not a zip") }))).status()).toBe(400);
  expect((await api.post(`${B}/parse`, files({ name: "menu.exe", buffer: Buffer.from("x") }))).status()).toBe(400);
  expect((await api.post(`${B}/parse`, files({ name: "menu.csv", buffer: file }))).status()).toBe(400);

  // Export in three formats; re-importing the export changes nothing and creates no duplicates.
  const exp = await api.get("/api/dashboard/export/menu?format=xlsx");
  expect(exp.status()).toBe(200);
  const buf = Buffer.from(await exp.body());
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const names = wb.getWorksheet("Menu Items")!.getColumn(3).values.slice(2);
  expect(names).toEqual(expect.arrayContaining(["Masala Chai", "Cold Coffee", "Vada Pav"]));
  for (const [fmt, name] of [["xlsx", "export.xlsx"], ["csv", "export.csv"], ["json", "export.json"]] as const) {
    const body = fmt === "xlsx" ? buf : Buffer.from(await (await api.get(`/api/dashboard/export/menu?format=${fmt}`)).body());
    const r = await parse(api, B, name, body);
    const again = await json<Preview>(await api.post(`${B}/preview`, { data: input(r.p, r.rows, "upsert") }));
    expect(again.summary, fmt).toMatchObject({ toCreate: 0, invalidRows: 0, duplicates: 0, newCategories: 0 });
  }

  const backup = await api.get("/api/dashboard/export/backup");
  expect(backup.status()).toBe(200);
  const data = JSON.parse((await backup.body()).toString());
  expect(data.restaurant.slug).toBe("cafe-mahi");
  expect(JSON.stringify(data)).not.toMatch(/passwordHash|tokenHash/);
  expect(JSON.stringify(data)).not.toContain("Paneer Tikka"); // other tenant's data never leaks

  // Another restaurant cannot see or undo this import.
  const other = await apiAs(OWNER_A.phone, OWNER_A.password);
  expect((await other.get(`${B}/history/${first.importId}`)).status()).toBe(404);
  expect((await other.post(`${B}/history/${first.importId}/undo`)).status()).toBe(404);
  expect((await other.get(`/api/admin/restaurants/000000000000000000000000/import/history`)).status()).toBe(403);
});

test("super admin imports into a chosen restaurant, sees its name, and can undo", async () => {
  const admin = await apiAs(ADMIN.email, ADMIN.password);
  const list = await json<{ items: { id: string; slug: string }[] }>(await admin.get("/api/admin/restaurants?q=cafe"));
  const cafe = list.items.find((r) => r.slug === "cafe-mahi")!;
  const A = `/api/admin/restaurants/${cafe.id}/import`;
  const { p, rows } = await parse(admin, A, "admin.xlsx", await xlsx([["Admin Specials", "", "Paneer Roll", "", 140, "Veg", "", "", "Yes", "", ""]]));
  expect(p.restaurant).toBe("Cafe Mahi");
  const preview = await json<Preview>(await admin.post(`${A}/preview`, { data: input(p, rows) }));
  expect(preview).toMatchObject({ restaurant: "Cafe Mahi", summary: { toCreate: 1, newCategories: 1 } });
  // Replace needs the exact restaurant name.
  const bad = await admin.post(`${A}/commit`, { data: { ...input(p, rows, "replace"), key: key(), confirmReplace: "Other Place" } });
  expect(bad.status()).toBe(400);
  const res = await json<Result>(await admin.post(`${A}/commit`, { data: { ...input(p, rows), key: key() } }));
  expect(res.totals).toMatchObject({ created: 1, categoriesCreated: 1 });

  const owner = await apiAs(OWNER_B.phone, OWNER_B.password);
  expect((await itemsOf(owner)).map((i) => i.name)).toContain("Paneer Roll");
  const hist = await json<{ imports: { id: string; restaurant: string }[] }>(await owner.get("/api/dashboard/import/history"));
  expect(hist.imports[0]).toMatchObject({ id: res.importId, restaurant: "Cafe Mahi" });
  const undo = await json<{ removed: number }>(await admin.post(`${A}/history/${res.importId}/undo`));
  expect(undo.removed).toBe(2);
  expect((await itemsOf(owner)).map((i) => i.name)).not.toContain("Paneer Roll");

  // Export from the admin page.
  const exp = await admin.get(`/api/admin/restaurants/${cafe.id}/export?format=csv`);
  expect(exp.status()).toBe(200);
  expect((await exp.body()).toString()).toContain("Masala Chai");
});
