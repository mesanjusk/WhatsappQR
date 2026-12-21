/**
 * Menu import: canonical fields, column auto-mapping and row validation.
 * Shared by the browser (instant feedback) and the server (authoritative checks).
 */
import type { FoodType } from "../types";

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_FILES = 6;
export const MAX_IMPORT_ITEMS = 5000;
export const MAX_IMPORT_ROWS = 10000;
export const IMPORT_EXTENSIONS = [".xlsx", ".xls", ".csv", ".json"] as const;

export const FIELDS = [
  { key: "category", label: "Category", required: true, synonyms: ["category", "categoryname", "section", "menusection", "maincategory", "group", "menucategory"] },
  { key: "subcategory", label: "Subcategory", synonyms: ["subcategory", "subcategoryname", "subcat", "subsection", "subgroup"] },
  { key: "name", label: "Item Name", required: true, synonyms: ["itemname", "item", "name", "dish", "dishname", "menuitem", "product", "productname", "title"] },
  { key: "description", label: "Description", synonyms: ["description", "desc", "details", "itemdescription", "about"] },
  { key: "price", label: "Price", required: true, synonyms: ["price", "rate", "mrp", "amount", "cost", "sellingprice", "baseprice", "priceinr", "pricers", "itemprice"] },
  { key: "discountPrice", label: "Discount Price", synonyms: ["discountprice", "offerprice", "saleprice", "specialprice", "discountedprice", "offer"] },
  { key: "foodType", label: "Food Type", synonyms: ["foodtype", "vegnonveg", "vegnonvegegg", "veg", "type", "diet", "vegtype"] },
  { key: "variantName", label: "Variant Name", synonyms: ["variantname", "variant", "size", "portion", "option", "quantity"] },
  { key: "variantPrice", label: "Variant Price", synonyms: ["variantprice", "sizeprice", "portionprice", "optionprice"] },
  { key: "halfPrice", label: "Half Price", synonyms: ["halfprice", "half"] },
  { key: "fullPrice", label: "Full Price", synonyms: ["fullprice", "full"] },
  { key: "imageUrl", label: "Image URL", synonyms: ["imageurl", "image", "photo", "photourl", "picture", "img", "imagelink", "imagefile", "photofile", "imagename", "photoname", "filename"] },
  { key: "dietary", label: "Dietary Tags", synonyms: ["dietarytags", "dietary", "tags", "diettags", "labels"] },
  { key: "allergens", label: "Allergens", synonyms: ["allergens", "allergen", "allergy", "allergies"] },
  { key: "spiceLevel", label: "Spice Level", synonyms: ["spicelevel", "spice", "spicy", "spiciness", "heat"] },
  { key: "bestseller", label: "Bestseller", synonyms: ["bestseller", "popular", "bestselling", "isbestseller"] },
  { key: "chefSpecial", label: "Chef Special", synonyms: ["chefspecial", "chefsspecial", "chefsrecommendation", "chefpick", "ischefspecial"] },
  { key: "todaySpecial", label: "Today's Special", synonyms: ["todaysspecial", "todayspecial", "dailyspecial", "special", "istodayspecial"] },
  { key: "available", label: "Available", synonyms: ["available", "availability", "instock", "isavailable"] },
  { key: "active", label: "Active", synonyms: ["active", "visible", "show", "enabled", "isactive"] },
  { key: "sortOrder", label: "Sort Order", synonyms: ["sortorder", "order", "position", "sequence", "displayorder"] },
  { key: "hindiName", label: "Hindi Name", synonyms: ["hindiname", "namehindi", "hindi", "nameinhindi"] },
  { key: "marathiName", label: "Marathi Name", synonyms: ["marathiname", "namemarathi", "marathi", "nameinmarathi"] },
] as const;

export type FieldKey = (typeof FIELDS)[number]["key"];
export const FIELD_KEYS = FIELDS.map((f) => f.key) as FieldKey[];
export const FIELD_LABEL = Object.fromEntries(FIELDS.map((f) => [f.key, f.label])) as Record<FieldKey, string>;
/** Columns of the downloadable template and of exports, in order. */
export const TEMPLATE_FIELDS: FieldKey[] = [
  "category", "subcategory", "name", "description", "price", "discountPrice", "foodType", "variantName", "variantPrice", "imageUrl",
  "dietary", "allergens", "spiceLevel", "bestseller", "chefSpecial", "todaySpecial", "available", "active", "sortOrder", "hindiName", "marathiName",
];

/** One source row: its row number in the file and the raw text of each mapped field. */
export interface RawRow {
  r: number;
  v: Partial<Record<FieldKey, string>>;
}
export interface RawCategory {
  name: string;
  description?: string;
  sortOrder?: string;
  active?: string;
  hindiName?: string;
  marathiName?: string;
}
export interface RawSubcategory extends RawCategory {
  category: string;
}

export const normHeader = (s: string) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

/** Suggests a column for each field (case-insensitive, flexible names). -1 = not in file. */
export function autoMap(headers: string[]): Record<FieldKey, number> {
  const normed = headers.map(normHeader);
  const used = new Set<number>();
  const map = Object.fromEntries(FIELD_KEYS.map((k) => [k, -1])) as Record<FieldKey, number>;
  // Exact synonym matches first, in synonym priority order, so "Chef Special" never lands on "Today's Special".
  for (const f of FIELDS) {
    for (const syn of f.synonyms) {
      const i = normed.findIndex((h, idx) => h === syn && !used.has(idx));
      if (i >= 0) {
        map[f.key] = i;
        used.add(i);
        break;
      }
    }
  }
  // Then headers that merely contain a synonym ("Price (₹)", "Dish Name in English").
  for (const f of FIELDS) {
    if (map[f.key] >= 0) continue;
    for (const syn of f.synonyms) {
      if (syn.length < 4) continue;
      const i = normed.findIndex((h, idx) => !used.has(idx) && h.includes(syn));
      if (i >= 0) {
        map[f.key] = i;
        used.add(i);
        break;
      }
    }
  }
  return map;
}

/** Turns table rows into RawRows using a column mapping. `firstRow` is the file row number of rows[0]. */
export function applyMapping(rows: string[][], map: Partial<Record<FieldKey, number>>, firstRow = 2): RawRow[] {
  const out: RawRow[] = [];
  rows.forEach((cells, i) => {
    const v: RawRow["v"] = {};
    let any = false;
    for (const k of FIELD_KEYS) {
      const idx = map[k];
      if (idx == null || idx < 0) continue;
      const s = String(cells[idx] ?? "").trim();
      if (s) {
        v[k] = s;
        any = true;
      }
    }
    if (any) out.push({ r: firstRow + i, v });
  });
  return out;
}

// ---------- value parsers ----------

/** Removes the apostrophe our exports add in front of text that looks like a formula. */
export function cleanText(s: string | undefined, max: number): string {
  let t = String(s ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (/^'[=+\-@\t\r]/.test(t)) t = t.slice(1);
  return t.replace(/\s+/g, " ").slice(0, max);
}

/** "₹1,250", "Rs. 120/-", "1,20,000", "60 /-", "120.50" → number. null = empty, NaN = not a price. */
export function parsePrice(s: string | undefined): number | null {
  const raw = String(s ?? "").trim();
  if (!raw || raw === "-" || raw === "—") return null;
  const t = raw
    .replace(/^'/, "")
    .replace(/(₹|rs\.?|inr|rupees?)/gi, "")
    .replace(/\/-?\s*$/, "")
    .replace(/[,\s]/g, "")
    .replace(/\.-$/, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100) / 100;
}

export function parseFoodType(s: string | undefined): FoodType | null | undefined {
  const raw = String(s ?? "").trim();
  if (!raw) return undefined;
  const t = normHeader(raw);
  if (["veg", "v", "vegetarian", "pureveg", "jain", "green"].includes(t) || raw === "शाकाहारी") return "veg";
  if (["nonveg", "nonvegetarian", "nv", "n", "red", "chicken", "mutton", "fish"].includes(t) || raw === "मांसाहारी") return "nonveg";
  if (["egg", "eggetarian", "e", "containsegg", "yellow"].includes(t) || raw === "अंडा") return "egg";
  return null;
}

export function parseBool(s: string | undefined): boolean | null | undefined {
  const t = String(s ?? "").trim().toLowerCase();
  if (!t) return undefined;
  if (["yes", "y", "true", "1", "available", "active", "on", "हाँ", "हो"].includes(t)) return true;
  if (["no", "n", "false", "0", "soldout", "sold out", "unavailable", "inactive", "hidden", "off", "नहीं", "नाही"].includes(t)) return false;
  return null;
}

export function parseSpice(s: string | undefined): number | null | undefined {
  const t = String(s ?? "").trim().toLowerCase();
  if (!t) return undefined;
  const words: Record<string, number> = { none: 0, no: 0, mild: 1, low: 1, medium: 2, med: 2, hot: 3, spicy: 3, high: 3, "extra hot": 3, "very hot": 3 };
  if (t in words) return words[t];
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : null;
}

export function parseList(s: string | undefined, maxItems: number): string[] {
  return String(s ?? "")
    .split(/[,;|\n]/)
    .map((x) => cleanText(x, 40))
    .filter(Boolean)
    .slice(0, maxItems);
}

export const PHOTO_FILE_RE = /\.(jpe?g|png|webp)$/i;

/**
 * What the Image URL cell holds:
 * - media / cloudinary: a photo already stored by SK QR Menu (linked directly);
 * - web: a public https link (the server downloads and re-encodes it after the import);
 * - file: the name of a photo file chosen together with the import file;
 * - other: anything else (ignored with a warning).
 */
export function imageUrlKind(url: string): "media" | "cloudinary" | "web" | "file" | "other" {
  if (/^(https?:\/\/[^/]+)?\/api\/media\/[a-f\d]{24}$/i.test(url)) return "media";
  if (/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//.test(url)) return "cloudinary";
  if (/^https:\/\/[^\s/?#]+\.[^\s/?#]+(\/\S*)?$/i.test(url)) return "web";
  if (!/[\\/:*?"<>|]/.test(url) && url.length <= 150 && PHOTO_FILE_RE.test(url)) return "file";
  return "other";
}

/**
 * Photo file names are matched without regard to case, surrounding spaces or the extension, so "Paneer-Tikka.png"
 * matches "paneer-tikka.jpg" in the sheet (AI tools and phones often save a different format than planned).
 */
export const photoKey = (name: string) => name.trim().toLowerCase().replace(/\.(jpe?g|png|webp)$/, "");

export const itemKey = (category: string, subcategory: string, name: string) =>
  [category, subcategory, name].map((s) => s.trim().toLowerCase().replace(/\s+/g, " ")).join("\u0001");
export const nameKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

// ---------- row validation ----------

export interface CleanRow {
  r: number;
  category: string;
  subcategory: string;
  name: string;
  description?: string;
  price: number | null;
  discountPrice?: number | null;
  foodType?: FoodType;
  variant: { name: string; price: number; discountPrice: number | null } | null;
  /** Half/Full price columns from older templates. */
  legacyVariants: { name: string; price: number }[];
  imageUrl?: string;
  dietary?: string[];
  allergens?: string[];
  spiceLevel?: number;
  bestseller?: boolean;
  chefSpecial?: boolean;
  todaySpecial?: boolean;
  available?: boolean;
  active?: boolean;
  sortOrder?: number;
  hindiName?: string;
  marathiName?: string;
}

export interface RowCheck {
  row: CleanRow | null;
  errors: string[];
  warnings: string[];
}

const MAX_PRICE = 1_000_000;

function priceField(label: string, s: string | undefined, errors: string[]): number | null {
  const p = parsePrice(s);
  if (p === null) return null;
  if (Number.isNaN(p)) {
    errors.push(`${label} "${s}" is not a valid price`);
    return null;
  }
  if (p < 0) errors.push(`${label} cannot be negative`);
  else if (p > MAX_PRICE) errors.push(`${label} is too large`);
  return p;
}

export function checkRow(raw: RawRow): RowCheck {
  const v = raw.v;
  const errors: string[] = [];
  const warnings: string[] = [];
  const category = cleanText(v.category, 100);
  const subcategory = cleanText(v.subcategory, 100);
  const name = cleanText(v.name, 150);
  if (!category) errors.push("Category is required");
  if (!name) errors.push("Item Name is required");
  if ((v.name ?? "").trim().length > 150) warnings.push("Item Name was shortened to 150 characters");

  const price = priceField("Price", v.price, errors);
  const discountPrice = priceField("Discount Price", v.discountPrice, errors);
  const variantPrice = priceField("Variant Price", v.variantPrice, errors);
  const half = priceField("Half Price", v.halfPrice, errors);
  const full = priceField("Full Price", v.fullPrice, errors);
  const variantName = cleanText(v.variantName, 40);

  let variant: CleanRow["variant"] = null;
  if (variantName) {
    const vp = variantPrice ?? price;
    if (vp == null) errors.push(`Price is required for variant "${variantName}"`);
    else variant = { name: variantName, price: vp, discountPrice: variantPrice != null ? discountPrice : null };
  } else if (variantPrice != null) errors.push("Variant Name is required when Variant Price is given");

  const legacyVariants = [
    ...(half != null ? [{ name: "Half", price: half }] : []),
    ...(full != null ? [{ name: "Full", price: full }] : []),
  ];
  if (price == null && !variant && !legacyVariants.length && !errors.some((e) => /price/i.test(e))) errors.push("Price is required");
  const base = variant ? (variantPrice != null ? price : null) : price;
  if (discountPrice != null && base != null && discountPrice >= base && base > 0) errors.push("Discount Price must be lower than Price");
  if (variant?.discountPrice != null && variant.discountPrice >= variant.price) errors.push("Discount Price must be lower than Variant Price");

  const foodType = parseFoodType(v.foodType);
  if (foodType === null) errors.push(`Food Type "${v.foodType}" must be Veg, Non-Veg or Egg`);
  else if (foodType === undefined) warnings.push("Food Type missing – will be saved as Veg after you confirm");

  const flags = { bestseller: v.bestseller, chefSpecial: v.chefSpecial, todaySpecial: v.todaySpecial, available: v.available, active: v.active } as const;
  const bools: Partial<Record<keyof typeof flags, boolean>> = {};
  for (const [k, s] of Object.entries(flags) as [keyof typeof flags, string | undefined][]) {
    const b = parseBool(s);
    if (b === null) errors.push(`${FIELD_LABEL[k]} "${s}" must be Yes or No`);
    else if (b !== undefined) bools[k] = b;
  }

  const spice = parseSpice(v.spiceLevel);
  if (spice === null) errors.push(`Spice Level "${v.spiceLevel}" must be 0–3 or Mild/Medium/Hot`);

  let sortOrder: number | undefined;
  if (v.sortOrder?.trim()) {
    const n = Number(v.sortOrder.trim());
    if (!Number.isInteger(n) || n < 0 || n > 100000) errors.push(`Sort Order "${v.sortOrder}" must be a whole number`);
    else sortOrder = n;
  }

  let imageUrl: string | undefined;
  if (v.imageUrl?.trim()) {
    const u = v.imageUrl.trim().slice(0, 500);
    const kind = imageUrlKind(u);
    if (kind === "other") warnings.push(/^http:\/\//i.test(u) ? "Image skipped – the link must start with https://" : "Image skipped – use an https:// link or a photo file name ending in .jpg, .png or .webp");
    else imageUrl = u;
  }

  if (errors.length) return { row: null, errors, warnings };
  return {
    errors,
    warnings,
    row: {
      r: raw.r, category, subcategory, name, price, variant, legacyVariants,
      ...(v.description?.trim() ? { description: cleanText(v.description, 1000) } : {}),
      ...(discountPrice != null && !variant ? { discountPrice } : {}),
      ...(foodType ? { foodType } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(v.dietary?.trim() ? { dietary: parseList(v.dietary, 10) } : {}),
      ...(v.allergens?.trim() ? { allergens: parseList(v.allergens, 15) } : {}),
      ...(spice != null ? { spiceLevel: spice } : {}),
      ...bools,
      ...(sortOrder != null ? { sortOrder } : {}),
      ...(v.hindiName?.trim() ? { hindiName: cleanText(v.hindiName, 200) } : {}),
      ...(v.marathiName?.trim() ? { marathiName: cleanText(v.marathiName, 200) } : {}),
    },
  };
}

// ---------- grouping rows into items ----------

export interface ImportItem {
  key: string;
  rows: number[];
  category: string;
  subcategory: string;
  name: string;
  description?: string;
  price: number;
  /** True when the file gave a price for the item itself (not only variant prices). */
  priceSupplied: boolean;
  discountPrice?: number | null;
  foodType?: FoodType;
  variants: { name: string; price: number; discountPrice: number | null }[] | null;
  imageUrl?: string;
  dietary?: string[];
  allergens?: string[];
  spiceLevel?: number;
  bestseller?: boolean;
  chefSpecial?: boolean;
  todaySpecial?: boolean;
  available?: boolean;
  active?: boolean;
  sortOrder?: number;
  hindiName?: string;
  marathiName?: string;
}

export interface RowResult {
  r: number;
  errors: string[];
  warnings: string[];
  /** Index into `items`, when the row belongs to a valid item. */
  item: number | null;
  duplicateOf?: number;
}

/**
 * Validates rows and merges variant rows of the same dish (same category, subcategory and name)
 * into one item. File order is preserved. The same dish name may appear in different categories.
 */
export function buildItems(rows: RawRow[]): { items: ImportItem[]; results: RowResult[] } {
  const items: ImportItem[] = [];
  const byKey = new Map<string, number>();
  const variantSeen = new Map<string, number>(); // key + variant → row
  const plainSeen = new Map<string, number>(); // key → row of the item-level row
  const results: RowResult[] = [];
  for (const raw of rows) {
    const { row, errors, warnings } = checkRow(raw);
    if (!row) {
      results.push({ r: raw.r, errors, warnings, item: null });
      continue;
    }
    const key = itemKey(row.category, row.subcategory, row.name);
    const vKey = row.variant ? `${key}\u0002${nameKey(row.variant.name)}` : null;
    if (vKey && variantSeen.has(vKey)) {
      results.push({ r: raw.r, errors: [`Duplicate of row ${variantSeen.get(vKey)} (same dish and variant)`], warnings, item: null, duplicateOf: variantSeen.get(vKey) });
      continue;
    }
    if (!vKey && plainSeen.has(key)) {
      results.push({ r: raw.r, errors: [`Duplicate of row ${plainSeen.get(key)} (same category, subcategory and dish)`], warnings, item: null, duplicateOf: plainSeen.get(key) });
      continue;
    }
    let idx = byKey.get(key);
    if (idx == null) {
      idx = items.length;
      byKey.set(key, idx);
      const { r: _r, variant: _v, legacyVariants, price, ...rest } = row;
      void _r; void _v;
      items.push({
        ...rest,
        key,
        rows: [],
        price: price ?? (legacyVariants.length ? Math.min(...legacyVariants.map((x) => x.price)) : 0),
        priceSupplied: (price != null && !row.variant) || legacyVariants.length > 0,
        variants: legacyVariants.length ? legacyVariants.map((x) => ({ ...x, discountPrice: null })) : null,
      });
    }
    const it = items[idx];
    if (it.variants && it.variants.length >= 20 && row.variant) {
      results.push({ r: raw.r, errors: ["A dish can have at most 20 variants"], warnings, item: null });
      continue;
    }
    it.rows.push(raw.r);
    if (row.variant) {
      variantSeen.set(vKey!, raw.r);
      it.variants = [...(it.variants ?? []), row.variant];
      if (!it.priceSupplied) it.price = Math.min(...it.variants.map((x) => x.price));
    } else {
      plainSeen.set(key, raw.r);
      if (it.rows.length > 1) {
        // An item-level row after variant rows: take its price and details.
        if (row.price != null) {
          it.price = row.price;
          it.priceSupplied = true;
        }
      }
    }
    // Fill details missing on earlier rows of the same dish.
    for (const k of ["description", "foodType", "imageUrl", "dietary", "allergens", "spiceLevel", "bestseller", "chefSpecial", "todaySpecial", "available", "active", "sortOrder", "hindiName", "marathiName"] as const) {
      if (it[k] === undefined && row[k] !== undefined) (it as unknown as Record<string, unknown>)[k] = row[k];
    }
    results.push({ r: raw.r, errors: [], warnings, item: idx });
  }
  return { items, results };
}
