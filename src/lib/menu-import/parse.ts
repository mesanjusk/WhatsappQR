import "server-only";
import { gunzipSync } from "node:zlib";
import ExcelJS from "exceljs";
import { BSON } from "mongodb";
import { parseCsv } from "../excel";
import { HttpError } from "../errors";
import {
  FIELD_LABEL, MAX_IMPORT_FILE_BYTES, MAX_IMPORT_FILES, MAX_IMPORT_ROWS, TEMPLATE_FIELDS, normHeader,
  type FieldKey, type RawCategory, type RawSubcategory,
} from "./fields";
import { inspectXlsxZip } from "./zip-guard";
import { readXls, XlsError } from "./xls";

export interface UploadedFile { name: string; data: Buffer }

export interface ParsedImport {
  fileName: string;
  kinds: string[];
  /** The menu items table: header names and data rows. */
  headers: string[];
  rows: string[][];
  /** File row number of rows[0] (for messages). */
  firstRow: number;
  categories: RawCategory[];
  subcategories: RawSubcategory[];
  warnings: string[];
}

const bad = (msg: string) => new HttpError(400, msg);

/** Accepts gzip-compressed uploads (browsers compress CSV/JSON to stay under hosting body limits). */
export function decodeUpload(name: string, data: Buffer): UploadedFile {
  if (name.endsWith(".gz")) {
    if (!(data[0] === 0x1f && data[1] === 0x8b)) throw bad("The upload was damaged. Please try again.");
    try {
      data = gunzipSync(data, { maxOutputLength: MAX_IMPORT_FILE_BYTES });
    } catch {
      throw bad(`${name.slice(0, -3)} is larger than 10 MB or damaged`);
    }
    name = name.slice(0, -3);
  }
  if (data.length > MAX_IMPORT_FILE_BYTES) throw bad(`${name} is larger than 10 MB`);
  if (!data.length) throw bad(`${name} is empty`);
  return { name: name.replace(/[^\w.\- ()\u0900-\u097F]/g, "_").slice(0, 120), data };
}

type Kind = "xlsx" | "xls" | "csv" | "json";

/** Detects the real file type from its bytes; the extension must agree. */
export function detectKind(f: UploadedFile): Kind {
  const ext = (f.name.match(/\.([a-z]+)$/i)?.[1] ?? "").toLowerCase();
  const d = f.data;
  const isZip = d[0] === 0x50 && d[1] === 0x4b;
  const isOle = d.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
  if (ext === "xlsx" || ext === "xls") {
    if (isZip) return "xlsx";
    if (isOle) return "xls";
    throw bad(`${f.name} is not a real Excel file`);
  }
  if (ext === "csv" || ext === "json") {
    if (isZip || isOle || d.subarray(0, 1024).includes(0)) throw bad(`${f.name} is not a text file`);
    const text = d.toString("utf8");
    if (text.includes("\uFFFD")) throw bad(`${f.name} must be saved as UTF-8 text`);
    if (ext === "json") return "json";
    return "csv";
  }
  throw bad(`${f.name}: only .xlsx, .xls, .csv and .json files are supported`);
}

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    // Formulas are never evaluated: only the value Excel saved with the file is used.
    if ("formula" in v || "sharedFormula" in v) return "result" in v && v.result != null && typeof v.result !== "object" ? cellText(v.result as ExcelJS.CellValue) : "";
    if ("text" in v) return String(v.text);
    if ("error" in v) return "";
  }
  return String(v);
}

interface Sheet { name: string; rows: string[][] }

async function readXlsx(data: Buffer): Promise<Sheet[]> {
  const problem = inspectXlsxZip(data);
  if (problem) throw bad(problem);
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(data as unknown as ArrayBuffer);
  } catch {
    throw bad("The Excel file could not be read. Open it in Excel, save it again as .xlsx and retry.");
  }
  return wb.worksheets.map((ws) => {
    const rows: string[][] = [];
    const cols = Math.min(ws.columnCount, 80);
    ws.eachRow({ includeEmpty: true }, (r, n) => {
      if (n > MAX_IMPORT_ROWS + 50) return;
      const vals: string[] = [];
      for (let c = 1; c <= cols; c++) vals.push(cellText(r.getCell(c).value).trim());
      rows[n - 1] = vals;
    });
    return { name: ws.name, rows: Array.from(rows, (r) => r ?? []) };
  });
}

const nonEmpty = (r: string[]) => r.some((c) => (c ?? "").trim() !== "");

/** Finds the header row (first row with at least two filled cells) and returns the table under it. */
function table(rows: string[][]): { headers: string[]; rows: string[][]; firstRow: number } | null {
  const h = rows.findIndex((r) => r.filter((c) => (c ?? "").trim()).length >= 2);
  if (h < 0) return null;
  const width = rows[h].length;
  const body = rows.slice(h + 1).map((r) => Array.from({ length: Math.max(width, r.length) }, (_, i) => (r[i] ?? "").trim()));
  // Keep row numbers stable: blank rows stay as empty arrays and are skipped later.
  return { headers: rows[h].map((c) => (c ?? "").trim()), rows: body, firstRow: h + 2 };
}

const SHEET = {
  items: ["menuitems", "items", "menu", "dishes", "products"],
  categories: ["categories", "category"],
  subcategories: ["subcategories", "subcategory"],
  skip: ["instructions", "readme", "help", "notes"],
};

function pickCategories(rows: string[][]): RawCategory[] {
  const t = table(rows);
  if (!t) return [];
  const idx = (names: string[]) => t.headers.findIndex((h) => names.includes(normHeader(h)));
  const c = { name: idx(["category", "categoryname", "name"]), d: idx(["description", "desc"]), s: idx(["sortorder", "order"]), a: idx(["active", "visible"]), hi: idx(["hindiname", "hindi"]), mr: idx(["marathiname", "marathi"]) };
  if (c.name < 0) return [];
  return t.rows.filter(nonEmpty).map((r) => ({ name: r[c.name] ?? "", description: r[c.d], sortOrder: r[c.s], active: r[c.a], hindiName: r[c.hi], marathiName: r[c.mr] })).filter((x) => x.name);
}
function pickSubcategories(rows: string[][]): RawSubcategory[] {
  const t = table(rows);
  if (!t) return [];
  const idx = (names: string[]) => t.headers.findIndex((h) => names.includes(normHeader(h)));
  const c = { cat: idx(["category", "categoryname"]), name: idx(["subcategory", "subcategoryname", "name"]), s: idx(["sortorder", "order"]), a: idx(["active", "visible"]), hi: idx(["hindiname", "hindi"]), mr: idx(["marathiname", "marathi"]) };
  if (c.cat < 0 || c.name < 0) return [];
  return t.rows.filter(nonEmpty).map((r) => ({ category: r[c.cat] ?? "", name: r[c.name] ?? "", sortOrder: r[c.s], active: r[c.a], hindiName: r[c.hi], marathiName: r[c.mr] })).filter((x) => x.name && x.category);
}

// ---------- JSON ----------

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => (v == null ? "" : typeof v === "object" ? (isObj(v) && "$oid" in v ? String(v.$oid) : "") : String(v));
const yn = (v: unknown) => (v === true ? "Yes" : v === false ? "No" : str(v));
const idOf = (v: unknown) => {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (isObj(v) && typeof v.$oid === "string") return v.$oid;
  if (typeof (v as { toHexString?: () => string }).toHexString === "function") return (v as { toHexString: () => string }).toHexString();
  return "";
};
const FOOD_LABEL: Record<string, string> = { veg: "Veg", nonveg: "Non-Veg", egg: "Egg" };

/** Database-style documents (exports, backups, MongoDB Extended JSON) gathered from all uploaded files. */
interface DocSet { categories: Json[]; subcategories: Json[]; items: Json[] }

function classify(arr: unknown[], into: DocSet, flat: Json[]) {
  for (const d of arr) {
    if (!isObj(d)) continue;
    if (d.deletedAt) continue; // deleted records are not imported
    const hasPrice = "price" in d || "variants" in d;
    if ("categoryId" in d && hasPrice) into.items.push(d);
    else if ("categoryId" in d) into.subcategories.push(d);
    else if ("_id" in d && "name" in d && !hasPrice && !("category" in d)) into.categories.push(d);
    else flat.push(d);
  }
}

function parseJsonFile(f: UploadedFile, into: DocSet, flat: Json[], cats: RawCategory[], subs: RawSubcategory[]) {
  let data: unknown;
  try {
    // Relaxed Extended JSON: {"$oid": …}, {"$date": …}, {"$numberInt": …} become plain values.
    data = BSON.EJSON.parse(f.data.toString("utf8").replace(/^\uFEFF/, ""), { relaxed: true });
  } catch {
    throw bad(`${f.name} is not valid JSON`);
  }
  if (Array.isArray(data)) return classify(data, into, flat);
  if (!isObj(data)) throw bad(`${f.name}: unrecognised JSON. Use the sample JSON template.`);
  // SK QR Menu export/template: names instead of ids.
  if (Array.isArray(data.items) && (data.format === "skqrmenu-menu" || !Array.isArray(data.menuItems))) {
    for (const c of (Array.isArray(data.categories) ? data.categories : []) as Json[])
      if (isObj(c) && str(c.name)) cats.push({ name: str(c.name), description: str(c.description), sortOrder: str(c.sortOrder), active: yn(c.active ?? c.isActive), hindiName: str(c.hindiName), marathiName: str(c.marathiName) });
    for (const s of (Array.isArray(data.subcategories) ? data.subcategories : []) as Json[])
      if (isObj(s) && str(s.name)) subs.push({ category: str(s.category), name: str(s.name), sortOrder: str(s.sortOrder), active: yn(s.active ?? s.isActive), hindiName: str(s.hindiName), marathiName: str(s.marathiName) });
    for (const it of data.items as unknown[]) {
      if (!isObj(it)) continue;
      const variants = Array.isArray(it.variants) ? (it.variants as Json[]).filter(isObj) : [];
      const base = { ...it };
      delete base.variants;
      if (!variants.length) flat.push(base);
      else for (const v of variants) flat.push({ ...base, discountPrice: v.discountPrice != null ? str(v.discountPrice) : "", variantName: str(v.name), variantPrice: str(v.price) });
    }
    return;
  }
  // Full backup (skqrmenu-backup) or an object holding collections.
  for (const key of ["categories", "subcategories", "menuItems", "items", "rows"]) if (Array.isArray(data[key])) classify(data[key] as unknown[], into, flat);
  if (!into.categories.length && !into.items.length && !flat.length) throw bad(`${f.name}: unrecognised JSON. Use the sample JSON template.`);
}

/** Converts database documents into name-based rows. Ids are only used to link records inside the upload. */
function docsToRows(set: DocSet, cats: RawCategory[], subs: RawSubcategory[], warnings: string[]): Json[] {
  const catName = new Map<string, string>();
  for (const c of set.categories) {
    const name = str(c.name);
    catName.set(idOf(c._id), name);
    const tr = isObj(c.translations) ? c.translations : {};
    cats.push({ name, description: str(c.description), sortOrder: str(c.sortOrder), active: yn(c.isActive), hindiName: str(isObj(tr.hi) ? tr.hi.name : ""), marathiName: str(isObj(tr.mr) ? tr.mr.name : "") });
  }
  const subName = new Map<string, string>();
  for (const s of set.subcategories) {
    const cat = catName.get(idOf(s.categoryId));
    if (!cat) {
      warnings.push(`Subcategory "${str(s.name)}" skipped: its category is not in the uploaded files`);
      continue;
    }
    subName.set(idOf(s._id), str(s.name));
    const tr = isObj(s.translations) ? s.translations : {};
    subs.push({ category: cat, name: str(s.name), sortOrder: str(s.sortOrder), active: yn(s.isActive), hindiName: str(isObj(tr.hi) ? tr.hi.name : ""), marathiName: str(isObj(tr.mr) ? tr.mr.name : "") });
  }
  const out: Json[] = [];
  for (const it of set.items) {
    const tr = isObj(it.translations) ? it.translations : {};
    const img = isObj(it.image) ? str(it.image.url) : "";
    const row: Json = {
      Category: catName.get(idOf(it.categoryId)) ?? str(it.category),
      Subcategory: it.subcategoryId ? subName.get(idOf(it.subcategoryId)) ?? "" : str(it.subcategory),
      "Item Name": str(it.name), Description: str(it.description), Price: str(it.price),
      "Discount Price": it.discountPrice != null ? str(it.discountPrice) : "", "Food Type": FOOD_LABEL[str(it.foodType)] ?? str(it.foodType),
      "Image URL": img, "Dietary Tags": Array.isArray(it.dietary) ? it.dietary.join(", ") : "", Allergens: Array.isArray(it.allergens) ? it.allergens.join(", ") : "",
      "Spice Level": str(it.spicyLevel), Bestseller: yn(it.isBestseller), "Chef Special": yn(it.isChefSpecial), "Today's Special": yn(it.isTodaySpecial),
      Available: yn(it.isAvailable), Active: yn(it.isActive), "Sort Order": str(it.sortOrder),
      "Hindi Name": str(isObj(tr.hi) ? tr.hi.name : ""), "Marathi Name": str(isObj(tr.mr) ? tr.mr.name : ""),
    };
    if (!row.Category) warnings.push(`"${str(it.name)}" has a category that is not in the uploaded files – upload categories.json with menuItems.json`);
    const variants = Array.isArray(it.variants) ? (it.variants as Json[]).filter(isObj) : [];
    if (!variants.length) out.push(row);
    else for (const v of variants) out.push({ ...row, "Discount Price": v.discountPrice != null ? str(v.discountPrice) : "", "Variant Name": str(v.name), "Variant Price": str(v.price) });
  }
  return out;
}

/** Parses one or more uploaded files into a single menu table plus category/subcategory lists. */
export async function parseImport(files: UploadedFile[]): Promise<ParsedImport> {
  if (!files.length) throw bad("Choose a file to import");
  if (files.length > MAX_IMPORT_FILES) throw bad(`Upload at most ${MAX_IMPORT_FILES} files at a time`);
  const kinds = files.map(detectKind);
  const jsonCount = kinds.filter((k) => k === "json").length;
  if (files.length > 1 && jsonCount !== files.length) throw bad("Upload one Excel or CSV file, or several JSON files (e.g. categories.json and menuItems.json) together");

  const warnings: string[] = [];
  const categories: RawCategory[] = [];
  const subcategories: RawSubcategory[] = [];
  let tbl: { headers: string[]; rows: string[][]; firstRow: number } | null = null;

  if (kinds[0] === "json") {
    const set: DocSet = { categories: [], subcategories: [], items: [] };
    const flat: Json[] = [];
    for (const f of files) parseJsonFile(f, set, flat, categories, subcategories);
    const objects = [...flat, ...docsToRows(set, categories, subcategories, warnings)];
    if (!objects.length && !categories.length) throw bad("No menu items were found in the JSON file(s)");
    // Column order: template columns first, then any other keys in the order they appear.
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const o of objects) for (const k of Object.keys(o)) if (!seen.has(k) && !["_id", "restaurantId", "categoryId", "subcategoryId", "createdAt", "updatedAt", "deletedAt", "variants", "translations", "image", "importId"].includes(k)) {
      seen.add(k);
      keys.push(k);
    }
    const rows = objects.map((o) => keys.map((k) => {
      const v = o[k];
      return Array.isArray(v) ? v.map(str).join(", ") : typeof v === "boolean" ? yn(v) : str(v);
    }));
    tbl = { headers: keys, rows, firstRow: 1 };
  } else {
    const f = files[0];
    let sheets: Sheet[];
    if (kinds[0] === "csv") sheets = [{ name: "csv", rows: parseCsv(f.data.toString("utf8")) }];
    else if (kinds[0] === "xls") {
      try {
        sheets = readXls(f.data);
      } catch (e) {
        throw bad(e instanceof XlsError ? e.message : "The .xls file could not be read. Open it in Excel and save as .xlsx.");
      }
    } else sheets = await readXlsx(f.data);
    const byName = (names: string[]) => sheets.find((s) => names.includes(normHeader(s.name)));
    const itemsSheet = byName(SHEET.items) ?? sheets.find((s) => ![...SHEET.categories, ...SHEET.subcategories, ...SHEET.skip].includes(normHeader(s.name)) && s.rows.some(nonEmpty));
    if (!itemsSheet) throw bad("The file has no menu items sheet");
    tbl = table(itemsSheet.rows);
    const catSheet = byName(SHEET.categories);
    const subSheet = byName(SHEET.subcategories);
    if (catSheet && catSheet !== itemsSheet) categories.push(...pickCategories(catSheet.rows));
    if (subSheet && subSheet !== itemsSheet) subcategories.push(...pickSubcategories(subSheet.rows));
  }
  if (!tbl || !tbl.headers.length) throw bad("The file has no header row. The first row must contain column names such as Category, Item Name and Price.");
  const dataRows = tbl.rows.filter(nonEmpty).length;
  if (dataRows > MAX_IMPORT_ROWS) throw bad(`The file has ${dataRows} rows. Import at most ${MAX_IMPORT_ROWS} rows (5,000 dishes) at a time.`);
  if (!dataRows) throw bad("The file has no menu items under the header row");
  return {
    fileName: files.map((f) => f.name).join(" + ").slice(0, 200),
    kinds,
    headers: tbl.headers.map((h, i) => h || `Column ${i + 1}`),
    rows: tbl.rows,
    firstRow: tbl.firstRow,
    categories: categories.slice(0, 2000),
    subcategories: subcategories.slice(0, 5000),
    warnings: warnings.slice(0, 50),
  };
}

/** Canonical column labels, used for JSON keys and template headers. */
export const LABELS = TEMPLATE_FIELDS.map((k: FieldKey) => FIELD_LABEL[k]);
