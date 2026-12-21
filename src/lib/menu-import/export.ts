import "server-only";
import ExcelJS from "exceljs";
import type { ObjectId } from "mongodb";
import { cols } from "../db";
import { toCsv } from "../csv";
import type { CategoryDoc, MenuItemDoc, SubcategoryDoc } from "../types";
import { FIELD_LABEL, TEMPLATE_FIELDS, type FieldKey } from "./fields";

const FOOD = { veg: "Veg", nonveg: "Non-Veg", egg: "Egg" } as const;
const yn = (b: boolean) => (b ? "Yes" : "No");

export interface MenuData { cats: CategoryDoc[]; subs: SubcategoryDoc[]; items: MenuItemDoc[] }

export async function loadMenu(restaurantId: ObjectId): Promise<MenuData> {
  const c = await cols();
  const f = { restaurantId, deletedAt: null };
  const [cats, subs, items] = await Promise.all([
    c.categories.find(f).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    c.subcategories.find(f).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    c.menuItems.find(f).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
  ]);
  return { cats, subs, items };
}

const absolute = (url: string, appUrl: string) => (url.startsWith("/") ? `${appUrl}${url}` : url);

/** One row per dish, or one row per variant (Variant Name/Price) for dishes with variants. */
export function menuRows(m: MenuData, appUrl: string): Record<FieldKey, string | number>[] {
  const sub = new Map(m.subs.map((s) => [s._id.toHexString(), s.name]));
  const rows: Record<FieldKey, string | number>[] = [];
  for (const cat of m.cats) {
    for (const i of m.items.filter((x) => x.categoryId.equals(cat._id))) {
      const base: Record<FieldKey, string | number> = {
        category: cat.name, subcategory: i.subcategoryId ? sub.get(i.subcategoryId.toHexString()) ?? "" : "", name: i.name, description: i.description ?? "",
        price: i.price, discountPrice: i.discountPrice ?? "", foodType: FOOD[i.foodType], variantName: "", variantPrice: "", halfPrice: "", fullPrice: "",
        imageUrl: i.image?.url ? absolute(i.image.url, appUrl) : "", dietary: (i.dietary ?? []).join(", "), allergens: (i.allergens ?? []).join(", "),
        spiceLevel: i.spicyLevel ?? 0, bestseller: yn(i.isBestseller), chefSpecial: yn(i.isChefSpecial), todaySpecial: yn(i.isTodaySpecial),
        available: yn(i.isAvailable), active: yn(i.isActive), sortOrder: i.sortOrder, hindiName: i.translations?.hi?.name ?? "", marathiName: i.translations?.mr?.name ?? "",
      };
      if (!i.variants?.length) rows.push(base);
      else for (const v of i.variants) rows.push({ ...base, discountPrice: v.discountPrice ?? "", variantName: v.name, variantPrice: v.price });
    }
  }
  return rows;
}

export function menuToJson(restaurant: string, cats: CategoryDoc[], subs: SubcategoryDoc[], items: MenuItemDoc[], appUrl = "") {
  const catName = new Map(cats.map((c) => [c._id.toHexString(), c.name]));
  const subName = new Map(subs.map((s) => [s._id.toHexString(), s.name]));
  return {
    format: "skqrmenu-menu",
    version: 1,
    restaurant,
    exportedAt: new Date().toISOString(),
    categories: cats.map((c) => ({ name: c.name, description: c.description ?? "", sortOrder: c.sortOrder, active: c.isActive, hindiName: c.translations?.hi?.name ?? "", marathiName: c.translations?.mr?.name ?? "" })),
    subcategories: subs.filter((s) => catName.has(s.categoryId.toHexString())).map((s) => ({ category: catName.get(s.categoryId.toHexString()), name: s.name, sortOrder: s.sortOrder, active: s.isActive, hindiName: s.translations?.hi?.name ?? "", marathiName: s.translations?.mr?.name ?? "" })),
    items: cats.flatMap((c) => items.filter((i) => i.categoryId.equals(c._id)).map((i) => ({
      category: c.name, subcategory: i.subcategoryId ? subName.get(i.subcategoryId.toHexString()) ?? "" : "", name: i.name, description: i.description ?? "",
      price: i.price, discountPrice: i.discountPrice, foodType: FOOD[i.foodType], variants: (i.variants ?? []).map((v) => ({ name: v.name, price: v.price, discountPrice: v.discountPrice ?? null })),
      imageUrl: i.image?.url ? absolute(i.image.url, appUrl) : "", dietary: i.dietary ?? [], allergens: i.allergens ?? [], spiceLevel: i.spicyLevel ?? 0,
      bestseller: i.isBestseller, chefSpecial: i.isChefSpecial, todaySpecial: i.isTodaySpecial, available: i.isAvailable, active: i.isActive, sortOrder: i.sortOrder,
      hindiName: i.translations?.hi?.name ?? "", marathiName: i.translations?.mr?.name ?? "",
    }))),
  };
}

const HEAD_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
const REQ_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFB45309" } };

function styleSheet(ws: ExcelJS.Worksheet, widths: number[], required: number[] = []) {
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.alignment = { vertical: "middle" };
  head.height = 22;
  head.eachCell((cell, n) => (cell.fill = required.includes(n) ? REQ_FILL : HEAD_FILL));
  ws.columns.forEach((c, i) => (c.width = widths[i] ?? 14));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
}

function listValidation(ws: ExcelJS.Worksheet, col: number, rows: number, values: string[]) {
  const letter = ws.getColumn(col).letter;
  for (let r = 2; r <= rows; r++) {
    ws.getCell(`${letter}${r}`).dataValidation = {
      type: "list", allowBlank: true, formulae: [`"${values.join(",")}"`], showErrorMessage: true, errorTitle: "Invalid value", error: `Choose one of: ${values.join(", ")}`,
    };
  }
}

/** Plain text only: values are written as text/numbers, never as formulas. */
export async function buildMenuWorkbook(data: { items: Record<FieldKey, string | number>[]; cats: (string | number)[][]; subs: (string | number)[][] }, opts: { title: string; template?: boolean }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SK QR Menu";
  wb.title = opts.title;
  const items = wb.addWorksheet("Menu Items");
  items.addRow(TEMPLATE_FIELDS.map((k) => FIELD_LABEL[k]));
  for (const r of data.items) items.addRow(TEMPLATE_FIELDS.map((k) => r[k] ?? ""));
  styleSheet(items, [18, 16, 28, 36, 9, 13, 11, 14, 13, 28, 16, 16, 11, 11, 12, 14, 10, 8, 10, 22, 22], [1, 3, 5]);
  const validRows = Math.max(data.items.length + 1, 1000);
  const col = (k: FieldKey) => TEMPLATE_FIELDS.indexOf(k) + 1;
  listValidation(items, col("foodType"), validRows, ["Veg", "Non-Veg", "Egg"]);
  for (const k of ["bestseller", "chefSpecial", "todaySpecial", "available", "active"] as FieldKey[]) listValidation(items, col(k), validRows, ["Yes", "No"]);
  listValidation(items, col("spiceLevel"), validRows, ["0", "1", "2", "3"]);
  for (const k of ["price", "discountPrice", "variantPrice"] as FieldKey[]) items.getColumn(col(k)).numFmt = "0.##";

  const cats = wb.addWorksheet("Categories");
  cats.addRow(["Category", "Description", "Sort Order", "Active", "Hindi Name", "Marathi Name"]);
  data.cats.forEach((r) => cats.addRow(r));
  styleSheet(cats, [24, 44, 11, 9, 22, 22], [1]);
  listValidation(cats, 4, Math.max(data.cats.length + 1, 200), ["Yes", "No"]);

  const subs = wb.addWorksheet("Subcategories");
  subs.addRow(["Category", "Subcategory", "Sort Order", "Active", "Hindi Name", "Marathi Name"]);
  data.subs.forEach((r) => subs.addRow(r));
  styleSheet(subs, [24, 24, 11, 9, 22, 22], [1, 2]);
  listValidation(subs, 4, Math.max(data.subs.length + 1, 300), ["Yes", "No"]);

  const help = wb.addWorksheet("Instructions");
  help.getColumn(1).width = 26;
  help.getColumn(2).width = 100;
  const lines: [string, string][] = [
    ["SK QR Menu – menu import", opts.template ? "Fill in the Menu Items sheet, then upload this file in Menu Management → Import Menu." : `Exported ${new Date().toISOString().slice(0, 10)}. You can edit this file and import it again.`],
    ["", ""],
    ["Required columns", "Category, Item Name and Price (orange headers). All other columns are optional."],
    ["Category / Subcategory", "Missing categories and subcategories are created automatically. Existing ones are matched by name (capital letters do not matter)."],
    ["Price", "Numbers only, or with ₹ / Rs / ,  / -  e.g. 120, ₹1,250, 120/-. No negative prices."],
    ["Discount Price", "Optional offer price. Must be lower than the price."],
    ["Food Type", "Veg, Non-Veg or Egg. If left empty you will be asked to confirm Veg before importing."],
    ["Variants (sizes, Half/Full)", "One row per variant with the same Category, Subcategory and Item Name, and a Variant Name and Variant Price, e.g. Veg Club Sandwich – Toasted 170 and Grilled 170."],
    ["Same dish, two categories", "Allowed: a dish is identified by Category + Subcategory + Item Name, so it can have a different price in each category."],
    ["Image URL", "Optional dish photo. Either an https:// link to a photo (Google Drive share links work; the photo must be shared with 'Anyone with the link'), or a photo file name such as aloo-poha.jpg – then choose those photo files (or one .zip of them) together with this file when importing; aloo-poha.png also matches aloo-poha.jpg. JPG, PNG or WebP. Links from an export are kept as they are."],
    ["Dietary Tags / Allergens", "Separate several values with commas, e.g. Jain, Gluten-free."],
    ["Spice Level", "0 (none) to 3 (hot), or None / Mild / Medium / Hot."],
    ["Yes / No columns", "Bestseller, Chef Special, Today's Special, Available and Active: Yes or No. Empty means No for flags and Yes for Available and Active."],
    ["Sort Order", "Optional whole number. Without it, dishes keep the order of this file."],
    ["Hindi / Marathi Name", "Optional translated dish names shown when guests switch language."],
    ["Categories sheet", "Optional: category descriptions (e.g. timings), order and translations."],
    ["Subcategories sheet", "Optional: subcategory order and translations."],
    ["", ""],
    ["Import modes", "Add new dishes only (default) · Update existing dishes · Add and update · Replace entire menu (owner only; a backup is kept and Undo is available)."],
    ["Limits", "Up to 10 MB and 5,000 dishes per file. Formulas and macros are never run."],
  ];
  lines.forEach(([a, b], i) => {
    const r = help.addRow([a, b]);
    r.getCell(2).alignment = { wrapText: true, vertical: "top" };
    r.getCell(1).font = { bold: true, ...(i === 0 ? { size: 14, color: { argb: "FF0F766E" } } : {}) };
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function menuWorkbookData(m: MenuData, appUrl: string) {
  const catName = new Map(m.cats.map((c) => [c._id.toHexString(), c.name]));
  return {
    items: menuRows(m, appUrl),
    cats: m.cats.map((c) => [c.name, c.description ?? "", c.sortOrder, yn(c.isActive), c.translations?.hi?.name ?? "", c.translations?.mr?.name ?? ""]),
    subs: m.subs.filter((s) => catName.has(s.categoryId.toHexString())).map((s) => [catName.get(s.categoryId.toHexString())!, s.name, s.sortOrder, yn(s.isActive), s.translations?.hi?.name ?? "", s.translations?.mr?.name ?? ""]),
  };
}

export function menuCsv(rows: Record<FieldKey, string | number>[]) {
  return toCsv([TEMPLATE_FIELDS.map((k) => FIELD_LABEL[k]), ...rows.map((r) => TEMPLATE_FIELDS.map((k) => r[k] ?? ""))]);
}

// ---------- sample template ----------

const S = (category: string, subcategory: string, name: string, price: number | "", extra: Partial<Record<FieldKey, string | number>> = {}): Record<FieldKey, string | number> => ({
  category, subcategory, name, description: "", price, discountPrice: "", foodType: "Veg", variantName: "", variantPrice: "", halfPrice: "", fullPrice: "", imageUrl: "",
  dietary: "", allergens: "", spiceLevel: "", bestseller: "", chefSpecial: "", todaySpecial: "", available: "Yes", active: "Yes", sortOrder: "", hindiName: "", marathiName: "", ...extra,
});

export const SAMPLE = {
  items: [
    S("Breakfast", "Indian", "Aloo Poha", 60, { hindiName: "आलू पोहा", marathiName: "आलू पोहे", imageUrl: "aloo-poha.jpg" }),
    S("Breakfast", "Indian", "Aloo Paratha", 100, { description: "Served with curd and pickle" }),
    S("Soup", "Veg Soup", "Cream of Tomato", 160),
    S("Main Course", "Paneer", "Paneer Butter Masala", 320, { bestseller: "Yes", spiceLevel: 1, allergens: "Dairy" }),
    S("Rice", "Biryani", "Veg Biryani", 310, { spiceLevel: 2 }),
    S("Beverages", "Hot Drinks", "Coffee", 65),
    S("Grilled Box", "", "Veg Club Sandwich", 170, { variantName: "Toasted", variantPrice: 170 }),
    S("Grilled Box", "", "Veg Club Sandwich", 170, { variantName: "Grilled", variantPrice: 170 }),
    S("Jain Main Course", "", "Paneer Butter Masala", 350, { dietary: "Jain", description: "No onion, no garlic" }),
  ],
  cats: [
    ["Breakfast", "Breakfast time 08:00 AM to 10:30 AM", 1, "Yes", "नाश्ता", "न्याहारी"],
    ["Soup", "", 2, "Yes", "", ""],
    ["Main Course", "", 3, "Yes", "", ""],
    ["Rice", "", 4, "Yes", "", ""],
    ["Beverages", "", 5, "Yes", "", ""],
    ["Grilled Box", "", 6, "Yes", "", ""],
    ["Jain Main Course", "Prepared without onion and garlic", 7, "Yes", "", ""],
  ] as (string | number)[][],
  subs: [
    ["Breakfast", "Indian", 1, "Yes", "", ""],
    ["Soup", "Veg Soup", 1, "Yes", "", ""],
    ["Main Course", "Paneer", 1, "Yes", "", ""],
    ["Rice", "Biryani", 1, "Yes", "", ""],
    ["Beverages", "Hot Drinks", 1, "Yes", "", ""],
  ] as (string | number)[][],
};

export function sampleJson() {
  const items = new Map<string, Record<string, unknown>>();
  for (const r of SAMPLE.items) {
    const key = `${r.category}|${r.subcategory}|${r.name}`;
    const it = items.get(key) ?? {
      category: r.category, subcategory: r.subcategory, name: r.name, description: r.description, price: r.price, foodType: r.foodType, variants: [] as unknown[],
      dietary: String(r.dietary || "").split(",").map((x) => x.trim()).filter(Boolean), allergens: String(r.allergens || "").split(",").map((x) => x.trim()).filter(Boolean),
      spiceLevel: r.spiceLevel === "" ? 0 : r.spiceLevel, bestseller: r.bestseller === "Yes", available: true, active: true, hindiName: r.hindiName, marathiName: r.marathiName,
    };
    if (r.variantName) (it.variants as unknown[]).push({ name: r.variantName, price: r.variantPrice, discountPrice: null });
    items.set(key, it);
  }
  return {
    format: "skqrmenu-menu",
    version: 1,
    categories: SAMPLE.cats.map(([name, description, sortOrder, active, hindiName, marathiName]) => ({ name, description, sortOrder, active: active === "Yes", hindiName, marathiName })),
    subcategories: SAMPLE.subs.map(([category, name, sortOrder]) => ({ category, name, sortOrder, active: true })),
    items: [...items.values()],
  };
}
