import "server-only";
import { ObjectId } from "mongodb";
import { cols } from "./db";
import { itemKey, readSheet, validateRows, type ImportRow, type ParsedRow } from "./excel";
import { badRequest } from "./errors";
import type { TenantContext } from "./auth/guards";
import type { MenuItemDoc, PriceVariant } from "./types";

export const MAX_IMPORT_BYTES = 3 * 1024 * 1024;

export async function readImportFile(req: Request) {
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("Choose an .xlsx or .csv file");
  if (file.size > MAX_IMPORT_BYTES) throw badRequest("File must be 3 MB or smaller");
  if (!/\.(xlsx|csv)$/i.test(file.name)) throw badRequest("Only .xlsx and .csv files are supported");
  const buf = Buffer.from(await file.arrayBuffer());
  if (/\.xlsx$/i.test(file.name) && !(buf[0] === 0x50 && buf[1] === 0x4b)) throw badRequest("This is not a valid .xlsx file");
  let rows: string[][];
  try {
    rows = await readSheet(buf, file.name);
  } catch {
    throw badRequest("The file could not be read. Please use the template.");
  }
  return { rows, mode: String(form?.get("mode") || "upsert") as "upsert" | "create_only" };
}

export interface PlannedRow {
  row: number;
  action: "create" | "update" | "skip" | "error";
  name: string;
  category: string;
  subcategory: string;
  messages: string[];
}

/** Builds the import plan: validation, duplicate detection (in-file and against the existing menu). */
export async function planImport(t: TenantContext, rows: string[][], mode: "upsert" | "create_only") {
  const { rows: parsed, headerError } = validateRows(rows);
  if (headerError) throw badRequest(headerError);
  const c = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [cats, subs, items] = await Promise.all([c.categories.find(f).toArray(), c.subcategories.find(f).toArray(), c.menuItems.find(f).toArray()]);
  const catName = new Map(cats.map((x) => [x._id.toHexString(), x.name]));
  const subName = new Map(subs.map((x) => [x._id.toHexString(), x.name]));
  const existing = new Map(items.map((i) => [itemKey(catName.get(i.categoryId.toHexString()) ?? "", i.subcategoryId ? subName.get(i.subcategoryId.toHexString()) ?? "" : "", i.name), i]));
  const seen = new Map<string, number>();
  const plan: (PlannedRow & { data: ImportRow | null; existingId: ObjectId | null })[] = [];
  for (const p of parsed as ParsedRow[]) {
    if (!p.data) {
      plan.push({ row: p.row, action: "error", name: "", category: "", subcategory: "", messages: p.errors, data: null, existingId: null });
      continue;
    }
    const d = p.data;
    const key = itemKey(d.category, d.subcategory, d.name);
    const base = { row: p.row, name: d.name, category: d.category, subcategory: d.subcategory, data: d };
    if (seen.has(key)) {
      plan.push({ ...base, action: "error", messages: [`Duplicate of row ${seen.get(key)} in this file`], existingId: null });
      continue;
    }
    seen.set(key, p.row);
    const ex = existing.get(key);
    if (ex) {
      if (mode === "create_only") plan.push({ ...base, action: "skip", messages: ["Already exists – skipped"], existingId: ex._id });
      else plan.push({ ...base, action: "update", messages: ["Existing item will be updated"], existingId: ex._id });
    } else plan.push({ ...base, action: "create", messages: [], existingId: null });
  }
  const summary = {
    total: plan.length,
    create: plan.filter((p) => p.action === "create").length,
    update: plan.filter((p) => p.action === "update").length,
    skip: plan.filter((p) => p.action === "skip").length,
    errors: plan.filter((p) => p.action === "error").length,
  };
  const newItems = summary.create;
  const limitExceeded = items.length + newItems > t.limits.maxItems;
  return { plan, summary, limitExceeded, cats, subs };
}

function variantsFor(d: ImportRow): PriceVariant[] {
  const v: PriceVariant[] = [];
  if (d.halfPrice != null) v.push({ name: "Half", price: d.halfPrice, discountPrice: null });
  if (d.fullPrice != null) v.push({ name: "Full", price: d.fullPrice, discountPrice: null });
  return v;
}

/** Applies a plan. Only valid rows are written; existing items keep their images and flags. */
export async function commitImport(t: TenantContext, rows: string[][], mode: "upsert" | "create_only") {
  const { plan, summary, limitExceeded, cats, subs } = await planImport(t, rows, mode);
  if (limitExceeded) throw badRequest(`This import would exceed your plan limit of ${t.limits.maxItems} items`);
  const c = await cols();
  const now = new Date();
  const catByName = new Map(cats.map((x) => [x.name.trim().toLowerCase(), x]));
  const subByKey = new Map(subs.map((x) => [`${x.categoryId.toHexString()}|${x.name.trim().toLowerCase()}`, x]));
  let catOrder = cats.length;
  let createdCats = 0;
  let createdSubs = 0;
  const sortCounter = new Map<string, number>();
  for (const p of plan) {
    if (!p.data || (p.action !== "create" && p.action !== "update")) continue;
    const d = p.data;
    let cat = catByName.get(d.category.toLowerCase());
    if (!cat) {
      if (cats.length + createdCats >= t.limits.maxCategories) throw badRequest(`Category limit (${t.limits.maxCategories}) reached while importing "${d.category}"`);
      cat = { _id: new ObjectId(), restaurantId: t.restaurantId, name: d.category, description: "", translations: {}, image: null, isActive: true, sortOrder: catOrder++, createdAt: now, updatedAt: now, deletedAt: null };
      await c.categories.insertOne(cat);
      catByName.set(d.category.toLowerCase(), cat);
      createdCats++;
    }
    let subId: ObjectId | null = null;
    if (d.subcategory) {
      const k = `${cat._id.toHexString()}|${d.subcategory.toLowerCase()}`;
      let sub = subByKey.get(k);
      if (!sub) {
        sub = { _id: new ObjectId(), restaurantId: t.restaurantId, categoryId: cat._id, name: d.subcategory, translations: {}, isActive: true, sortOrder: subByKey.size, createdAt: now, updatedAt: now, deletedAt: null };
        await c.subcategories.insertOne(sub);
        subByKey.set(k, sub);
        createdSubs++;
      }
      subId = sub._id;
    }
    const translations = {
      ...(d.hindiName ? { hi: { name: d.hindiName } } : {}),
      ...(d.marathiName ? { mr: { name: d.marathiName } } : {}),
    };
    const fields = {
      name: d.name, description: d.description, foodType: d.foodType, price: d.price, variants: variantsFor(d), isAvailable: d.available,
      categoryId: cat._id, subcategoryId: subId, updatedAt: now,
    };
    if (p.action === "update" && p.existingId) {
      const set: Record<string, unknown> = { ...fields };
      if (d.hindiName) set["translations.hi.name"] = d.hindiName;
      if (d.marathiName) set["translations.mr.name"] = d.marathiName;
      if (!d.description) delete set.description;
      await c.menuItems.updateOne({ _id: p.existingId, restaurantId: t.restaurantId }, { $set: set });
    } else {
      const ck = cat._id.toHexString();
      if (!sortCounter.has(ck)) sortCounter.set(ck, await c.menuItems.countDocuments({ restaurantId: t.restaurantId, categoryId: cat._id, deletedAt: null }));
      const order = sortCounter.get(ck)!;
      sortCounter.set(ck, order + 1);
      const doc: MenuItemDoc = {
        _id: new ObjectId(), restaurantId: t.restaurantId, ...fields, translations, image: null, discountPrice: null, dietary: [], allergens: [], spicyLevel: 0,
        isBestseller: false, isChefSpecial: false, isTodaySpecial: false, isActive: true, sortOrder: order, createdAt: now, deletedAt: null,
      };
      await c.menuItems.insertOne(doc);
    }
  }
  return { summary, createdCategories: createdCats, createdSubcategories: createdSubs };
}
