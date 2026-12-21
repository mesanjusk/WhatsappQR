import ExcelJS from "exceljs";
import type { FoodType } from "./types";

export const TEMPLATE_COLUMNS = [
  "Category", "Subcategory", "Item Name", "Description", "Food Type", "Price", "Half Price", "Full Price", "Available", "Hindi Name", "Marathi Name",
] as const;

export interface ImportRow {
  row: number;
  category: string;
  subcategory: string;
  name: string;
  description: string;
  foodType: FoodType;
  price: number;
  halfPrice: number | null;
  fullPrice: number | null;
  available: boolean;
  hindiName: string;
  marathiName: string;
}

export interface ParsedRow {
  row: number;
  data: ImportRow | null;
  errors: string[];
}

/** Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(field); rows.push(row); row = []; field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("result" in v) return String(v.result ?? "");
    if ("text" in v) return String(v.text);
    if (v instanceof Date) return v.toISOString();
  }
  return String(v);
}

export async function readSheet(buf: Buffer, filename: string): Promise<string[][]> {
  if (/\.csv$/i.test(filename)) return parseCsv(buf.toString("utf8"));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const out: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const vals: string[] = [];
    for (let c = 1; c <= Math.max(r.cellCount, TEMPLATE_COLUMNS.length); c++) vals.push(cellText(r.getCell(c).value).trim());
    out.push(vals);
  });
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

function parseFoodType(v: string): FoodType | null {
  const s = norm(v);
  if (!s || s === "veg" || s === "vegetarian" || s === "v") return "veg";
  if (["nonveg", "nonvegetarian", "nv"].includes(s)) return "nonveg";
  if (["egg", "eggetarian", "e"].includes(s)) return "egg";
  return null;
}

function parseNum(v: string): number | null | "bad" {
  const t = v.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return "bad";
  return Math.round(n * 100) / 100;
}

function parseBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (!s || ["yes", "y", "true", "1", "available"].includes(s)) return true;
  if (["no", "n", "false", "0", "soldout", "sold out", "unavailable"].includes(s)) return false;
  return null;
}

/** Validates spreadsheet rows against the template. Header row is required. */
export function validateRows(rows: string[][]): { rows: ParsedRow[]; headerError: string | null } {
  if (!rows.length) return { rows: [], headerError: "The file is empty" };
  const header = rows[0].map(norm);
  const idx = Object.fromEntries(TEMPLATE_COLUMNS.map((c) => [c, header.indexOf(norm(c))])) as Record<(typeof TEMPLATE_COLUMNS)[number], number>;
  const missing = (["Category", "Item Name"] as const).filter((c) => idx[c] < 0);
  if (missing.length) return { rows: [], headerError: `Missing required column(s): ${missing.join(", ")}. Please use the template.` };
  if (idx["Price"] < 0 && idx["Half Price"] < 0 && idx["Full Price"] < 0) return { rows: [], headerError: "Missing a price column (Price, Half Price or Full Price)" };
  if (rows.length > 2001) return { rows: [], headerError: "Too many rows. Import at most 2000 items at a time." };

  const get = (r: string[], c: (typeof TEMPLATE_COLUMNS)[number]) => (idx[c] >= 0 ? (r[idx[c]] ?? "").trim() : "");
  const parsed: ParsedRow[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const errors: string[] = [];
    const category = get(r, "Category").slice(0, 100);
    const name = get(r, "Item Name").slice(0, 150);
    if (!category) errors.push("Category is required");
    if (!name) errors.push("Item Name is required");
    const ft = parseFoodType(get(r, "Food Type"));
    if (!ft) errors.push(`Food Type "${get(r, "Food Type")}" must be Veg, Non-Veg or Egg`);
    const price = parseNum(get(r, "Price"));
    const half = parseNum(get(r, "Half Price"));
    const full = parseNum(get(r, "Full Price"));
    for (const [label, v] of [["Price", price], ["Half Price", half], ["Full Price", full]] as const) {
      if (v === "bad") errors.push(`${label} must be a number`);
      else if (typeof v === "number" && v < 0) errors.push(`${label} cannot be negative`);
    }
    const nums = [price, half, full].filter((v): v is number => typeof v === "number");
    if (!nums.length && !errors.some((e) => e.includes("Price"))) errors.push("At least one price is required");
    const avail = parseBool(get(r, "Available"));
    if (avail === null) errors.push(`Available "${get(r, "Available")}" must be Yes or No`);
    if (errors.length) {
      parsed.push({ row: i + 1, data: null, errors });
      continue;
    }
    const h = typeof half === "number" ? half : null;
    const f = typeof full === "number" ? full : null;
    parsed.push({
      row: i + 1,
      errors: [],
      data: {
        row: i + 1, category, subcategory: get(r, "Subcategory").slice(0, 100), name, description: get(r, "Description").slice(0, 1000),
        foodType: ft!, price: typeof price === "number" ? price : (h ?? f ?? 0), halfPrice: h, fullPrice: f, available: avail!,
        hindiName: get(r, "Hindi Name").slice(0, 200), marathiName: get(r, "Marathi Name").slice(0, 200),
      },
    });
  }
  return { rows: parsed, headerError: null };
}

export const itemKey = (category: string, subcategory: string, name: string) =>
  [category, subcategory, name].map((s) => s.trim().toLowerCase().replace(/\s+/g, " ")).join("\u0001");

export async function buildWorkbook(rows: (string | number)[][], sheetName = "Menu"): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SK QR Menu";
  const ws = wb.addWorksheet(sheetName);
  ws.addRow([...TEMPLATE_COLUMNS]);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF059669" } };
  for (const r of rows) ws.addRow(r);
  ws.columns.forEach((c, i) => (c.width = [18, 18, 28, 40, 11, 9, 11, 11, 10, 24, 24][i] ?? 14));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const TEMPLATE_SAMPLE: (string | number)[][] = [
  ["Starters", "Paneer Starters", "Paneer Tikka", "Cottage cheese marinated in spices and grilled in tandoor", "Veg", 260, "", "", "Yes", "पनीर टिक्का", "पनीर टिक्का"],
  ["Main Course", "Chicken", "Butter Chicken", "Creamy tomato gravy", "Non-Veg", "", 220, 380, "Yes", "बटर चिकन", "बटर चिकन"],
  ["Beverages", "", "Masala Chaas", "Spiced buttermilk", "Veg", 40, "", "", "Yes", "मसाला छाछ", "मसाला ताक"],
];
