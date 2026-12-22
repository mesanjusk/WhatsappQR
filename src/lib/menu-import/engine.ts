import "server-only";
import { ObjectId, type AnyBulkWriteOperation, type ClientSession, type Collection, type Document } from "mongodb";
import { z } from "zod";
import { cols, getClient, supportsTransactions } from "../db";
import { env } from "../env";
import { libraryByKeys, libraryKey } from "../photo-library";
import { HttpError } from "../errors";
import type { TenantContext } from "../auth/guards";
import type { CategoryDoc, ImageRef, ImportMode, ImportPhoto, MenuImportDoc, MenuItemDoc, SubcategoryDoc } from "../types";
import {
  FIELD_KEYS, MAX_IMPORT_ITEMS, MAX_IMPORT_ROWS, buildItems, cleanText, imageUrlKind, itemKey, nameKey, parseBool,
  type ImportItem, type RawCategory,
} from "./fields";
import { menuToJson } from "./export";

// ---------- input ----------

const rawCat = z.object({
  name: z.string().max(300),
  description: z.string().max(2000).optional(),
  sortOrder: z.string().max(20).optional(),
  active: z.string().max(20).optional(),
  hindiName: z.string().max(400).optional(),
  marathiName: z.string().max(400).optional(),
});

export const importInputSchema = z.object({
  rows: z.array(z.object({ r: z.number().int().min(0).max(10_000_000), v: z.partialRecord(z.enum(FIELD_KEYS as [string, ...string[]]), z.string().max(2000)) })).max(MAX_IMPORT_ROWS, `Import at most ${MAX_IMPORT_ROWS} rows at a time`),
  categories: z.array(rawCat).max(2000).optional().default([]),
  subcategories: z.array(rawCat.extend({ category: z.string().max(300) })).max(5000).optional().default([]),
  mode: z.enum(["add", "update", "upsert", "replace"]).default("add"),
  fileName: z.string().trim().max(200).optional().default("menu"),
  /** Fill dishes that have no photo from the shared photo library, matched by dish name. */
  useLibrary: z.boolean().optional().default(true),
});
export type ImportInput = z.infer<typeof importInputSchema>;

export const commitSchema = importInputSchema.extend({
  key: z.string().regex(/^[\w-]{8,64}$/, "Invalid import key"),
  confirmFoodType: z.boolean().optional().default(false),
  confirmReplace: z.string().max(300).optional().default(""),
});
export type CommitInput = z.infer<typeof commitSchema>;

// ---------- planning ----------

export type RowStatus = "new" | "update" | "skip" | "duplicate" | "error";

export interface PlannedItem {
  item: ImportItem;
  status: "create" | "update" | "skip" | "duplicate" | "error";
  existing: MenuItemDoc | null;
  message: string;
  image: ImageLookup;
}

/** A photo that is saved to the dish after the import: downloaded from a link, or uploaded as a file. */
export interface PendingPhotoRef { pending: "url" | "file"; ref: string }
export type ImageLookup = ImageRef | PendingPhotoRef | null | undefined;
export const isStored = (x: ImageLookup): x is ImageRef => !!x && "url" in x;
export const isPending = (x: ImageLookup): x is PendingPhotoRef => !!x && "pending" in x;

export interface ImportPlan {
  items: PlannedItem[];
  rows: { r: number; status: RowStatus; errors: string[]; warnings: string[] }[];
  newCategories: string[];
  newSubcategories: { category: string; name: string }[];
  deletions: { items: MenuItemDoc[]; categories: CategoryDoc[]; subcategories: SubcategoryDoc[] };
  summary: {
    totalRows: number; validItems: number; newCategories: number; newSubcategories: number; duplicates: number;
    toCreate: number; toUpdate: number; skipped: number; invalidRows: number; toDelete: number; missingFoodType: number;
  };
  limitError: string | null;
  /** Photos that will be saved after the import: how many come from links, and which file names are needed. */
  /**
   * skipped: photos named for dishes this mode leaves alone (e.g. already on the menu in "add" mode).
   * library: dishes without a photo that get one from the photo library; inLibrary: photo files that the library
   * has under the same name (used when the file itself is not chosen).
   */
  photos: { links: number; files: string[]; skipped: number; skippedExisting: number; library: number; inLibrary: string[] };
  existing: { cats: CategoryDoc[]; subs: SubcategoryDoc[]; items: MenuItemDoc[] };
}

const MODE_TEXT: Record<ImportMode, string> = {
  add: "Add new dishes only",
  update: "Update existing dishes",
  upsert: "Add and update",
  replace: "Replace entire menu",
};
export const modeLabel = (m: ImportMode) => MODE_TEXT[m];

async function resolveImages(t: TenantContext, items: ImportItem[]): Promise<Map<string, ImageLookup>> {
  const out = new Map<string, ImageLookup>();
  const mediaIds = new Set<string>();
  for (const it of items) if (it.imageUrl && imageUrlKind(it.imageUrl) === "media") mediaIds.add(it.imageUrl.split("/").pop()!);
  const owned = new Set<string>();
  if (mediaIds.size) {
    const { media } = await cols();
    const docs = await media.find({ _id: { $in: [...mediaIds].map((id) => new ObjectId(id)) }, restaurantId: t.restaurantId }, { projection: { _id: 1 } }).toArray();
    for (const d of docs) owned.add(d._id.toHexString());
  }
  const cloud = env.cloudinary?.cloudName;
  for (const it of items) {
    const u = it.imageUrl;
    if (!u) continue;
    const kind = imageUrlKind(u);
    if (kind === "media") {
      const id = u.split("/").pop()!;
      out.set(u, owned.has(id) ? { url: `/api/media/${id}`, provider: "mongo" } : null);
    } else if (kind === "cloudinary" && cloud && u.startsWith(`https://res.cloudinary.com/${cloud}/`)) {
      out.set(u, { url: u, provider: "cloudinary" });
    } else if (kind === "cloudinary" || kind === "web") {
      // Someone else's Cloudinary or any other site: downloaded and stored as this restaurant's own photo.
      out.set(u, { pending: "url", ref: u });
    } else if (kind === "file") {
      out.set(u, { pending: "file", ref: u.trim() });
    }
  }
  return out;
}

export async function planImport(t: TenantContext, input: ImportInput): Promise<ImportPlan> {
  // Rows with no text in any column (e.g. formatted but empty spreadsheet rows) are ignored.
  input = { ...input, rows: input.rows.filter((x) => Object.values(x.v).some((v) => v != null && v.trim() !== "")) };
  const { items, results } = buildItems(input.rows);
  if (items.length > MAX_IMPORT_ITEMS) throw new HttpError(400, `This file has ${items.length} dishes. Import at most ${MAX_IMPORT_ITEMS} at a time.`);
  const c = await cols();
  const f = { restaurantId: t.restaurantId, deletedAt: null };
  const [cats, subs, existingItems] = await Promise.all([
    c.categories.find(f).sort({ sortOrder: 1 }).toArray(),
    c.subcategories.find(f).sort({ sortOrder: 1 }).toArray(),
    c.menuItems.find(f).toArray(),
  ]);
  const catById = new Map(cats.map((x) => [x._id.toHexString(), x]));
  const subById = new Map(subs.map((x) => [x._id.toHexString(), x]));
  const catNames = new Set(cats.map((x) => nameKey(x.name)));
  const subNames = new Set(subs.map((x) => `${nameKey(catById.get(x.categoryId.toHexString())?.name ?? "")}|${nameKey(x.name)}`));
  const byKey = new Map<string, MenuItemDoc>();
  for (const i of existingItems) {
    const cat = catById.get(i.categoryId.toHexString());
    if (!cat) continue;
    const sub = i.subcategoryId ? subById.get(i.subcategoryId.toHexString()) : null;
    byKey.set(itemKey(cat.name, sub?.name ?? "", i.name), i);
  }
  const images = await resolveImages(t, items);
  const canCats = t.can("categories.edit");
  const mode = input.mode as ImportMode;

  const newCategories: string[] = [];
  const newCatSet = new Set<string>();
  const newSubcategories: { category: string; name: string }[] = [];
  const newSubSet = new Set<string>();
  const needCat = (name: string) => {
    const k = nameKey(name);
    if (catNames.has(k) || newCatSet.has(k)) return;
    newCatSet.add(k);
    newCategories.push(cleanText(name, 100));
  };
  const needSub = (cat: string, name: string) => {
    const k = `${nameKey(cat)}|${nameKey(name)}`;
    if (subNames.has(k) || newSubSet.has(k)) return;
    newSubSet.add(k);
    newSubcategories.push({ category: cleanText(cat, 100), name: cleanText(name, 100) });
  };
  // Categories and subcategories listed on their own sheets are created too (except in update-only mode).
  if (mode !== "update") {
    for (const rc of input.categories) if (cleanText(rc.name, 100)) needCat(rc.name);
    for (const rs of input.subcategories) if (cleanText(rs.name, 100) && cleanText(rs.category, 100)) {
      needCat(rs.category);
      needSub(rs.category, rs.name);
    }
  }

  const planned: PlannedItem[] = items.map((item) => {
    const existing = byKey.get(item.key) ?? null;
    const image = item.imageUrl ? images.get(item.imageUrl) : undefined;
    let status: PlannedItem["status"];
    let message = "";
    if (existing) {
      if (mode === "add") {
        status = "duplicate";
        message = "Already in your menu – skipped (Add new dishes only)";
      } else status = "update";
    } else if (mode === "update") {
      status = "skip";
      message = "Not in your current menu – skipped (Update existing dishes only)";
    } else status = "create";
    if (status === "create") {
      const catNew = !catNames.has(nameKey(item.category));
      const subNew = !!item.subcategory && !subNames.has(`${nameKey(item.category)}|${nameKey(item.subcategory)}`);
      if ((catNew || subNew) && !canCats) {
        status = "error";
        message = `You don't have permission to create ${catNew ? `category "${item.category}"` : `subcategory "${item.subcategory}"`}`;
      } else {
        needCat(item.category);
        if (item.subcategory) needSub(item.category, item.subcategory);
      }
    }
    return { item, status, existing, message, image };
  });

  const matched = new Set(planned.filter((p) => p.existing && p.status !== "error").map((p) => p.existing!._id.toHexString()));
  const deletions: ImportPlan["deletions"] = { items: [], categories: [], subcategories: [] };
  if (mode === "replace") {
    deletions.items = existingItems.filter((i) => !matched.has(i._id.toHexString()));
    const keepCats = new Set([...planned.filter((p) => p.status === "create" || p.status === "update").map((p) => nameKey(p.item.category)), ...input.categories.map((x) => nameKey(x.name)), ...input.subcategories.map((x) => nameKey(x.category))]);
    const keepSubs = new Set([
      ...planned.filter((p) => (p.status === "create" || p.status === "update") && p.item.subcategory).map((p) => `${nameKey(p.item.category)}|${nameKey(p.item.subcategory)}`),
      ...input.subcategories.map((x) => `${nameKey(x.category)}|${nameKey(x.name)}`),
    ]);
    deletions.categories = cats.filter((x) => !keepCats.has(nameKey(x.name)));
    deletions.subcategories = subs.filter((x) => {
      const cat = catById.get(x.categoryId.toHexString());
      return !cat || !keepCats.has(nameKey(cat.name)) || !keepSubs.has(`${nameKey(cat.name)}|${nameKey(x.name)}`);
    });
  }

  const rowStatus = new Map<number, RowStatus>();
  const itemOfRow = new Map<number, PlannedItem>();
  planned.forEach((p) => p.item.rows.forEach((r) => itemOfRow.set(r, p)));
  const rows = results.map((res) => {
    const errors = [...res.errors];
    const warnings = [...res.warnings];
    let status: RowStatus;
    if (res.duplicateOf != null) status = "duplicate";
    else if (res.item == null) status = "error";
    else {
      const p = itemOfRow.get(res.r)!;
      status = p.status === "create" ? "new" : p.status === "update" ? "update" : p.status === "duplicate" ? "duplicate" : p.status === "skip" ? "skip" : "error";
      if (p.message) (p.status === "error" ? errors : warnings).push(p.message);
      if (p.item.imageUrl && p.image === null) warnings.push("Image skipped – it is not a photo of this restaurant on SK QR Menu");
      if (isPending(p.image) && p.image.pending === "url" && (p.status === "create" || p.status === "update")) warnings.push("Photo will be downloaded from the link after the import");
    }
    rowStatus.set(res.r, status);
    return { r: res.r, status, errors, warnings };
  });

  const toCreate = planned.filter((p) => p.status === "create").length;
  const toUpdate = planned.filter((p) => p.status === "update").length;
  const finalItems = existingItems.length - deletions.items.length + toCreate;
  const finalCats = cats.length - deletions.categories.length + newCategories.length;
  let limitError: string | null = null;
  if (finalItems > t.limits.maxItems) limitError = `This import would bring the menu to ${finalItems} dishes. Your plan allows ${t.limits.maxItems}.`;
  else if (finalCats > t.limits.maxCategories) limitError = `This import would bring the menu to ${finalCats} categories. Your plan allows ${t.limits.maxCategories}.`;

  // Shared photo library: dishes without any photo get the library photo with the same dish name.
  let libraryFilled = 0;
  let inLibrary: string[] = [];
  if (input.useLibrary) {
    const wantsPhoto = (p: PlannedItem) => !p.item.imageUrl && (p.status === "create" || (p.status === "update" && !p.existing?.image));
    const fileRefs = planned.filter((p) => (p.status === "create" || p.status === "update") && isPending(p.image) && p.image.pending === "file").map((p) => (p.image as PendingPhotoRef).ref);
    const lib = await libraryByKeys([...planned.filter(wantsPhoto).map((p) => libraryKey(p.item.name)), ...fileRefs.map(libraryKey)]);
    for (const p of planned) {
      const img = wantsPhoto(p) ? lib.get(libraryKey(p.item.name)) : undefined;
      if (img) {
        p.image = img;
        libraryFilled++;
      }
    }
    inLibrary = [...new Set(fileRefs.filter((r) => lib.has(libraryKey(r))))];
  }

  const withPhoto = planned.filter((p) => (p.status === "create" || p.status === "update") && isPending(p.image));
  const photos = {
    links: withPhoto.filter((p) => (p.image as PendingPhotoRef).pending === "url").length,
    files: [...new Set(withPhoto.filter((p) => (p.image as PendingPhotoRef).pending === "file").map((p) => (p.image as PendingPhotoRef).ref))],
    skipped: planned.filter((p) => (p.status === "duplicate" || p.status === "skip") && isPending(p.image)).length,
    skippedExisting: planned.filter((p) => p.status === "duplicate" && isPending(p.image)).length,
    library: libraryFilled,
    inLibrary,
  };
  return {
    items: planned,
    rows,
    photos,
    newCategories,
    newSubcategories,
    deletions,
    limitError,
    existing: { cats, subs, items: existingItems },
    summary: {
      totalRows: rows.length,
      validItems: planned.filter((p) => p.status !== "error").length,
      newCategories: newCategories.length,
      newSubcategories: newSubcategories.length,
      duplicates: rows.filter((r) => r.status === "duplicate").length,
      toCreate,
      toUpdate,
      skipped: planned.filter((p) => p.status === "skip").length,
      invalidRows: rows.filter((r) => r.status === "error").length,
      toDelete: deletions.items.length,
      missingFoodType: planned.filter((p) => p.status === "create" && !p.item.foodType).length,
    },
  };
}

// ---------- commit ----------

const BATCH = 400;
const STALE_MS = 15 * 60 * 1000;

function translationsFor(hi?: string, mr?: string) {
  return { ...(hi ? { hi: { name: hi } } : {}), ...(mr ? { mr: { name: mr } } : {}) };
}

/** Fields an import sets on an existing dish: only the ones the file supplied. */
function itemSet(it: ImportItem, image: ImageLookup): Record<string, unknown> {
  const s: Record<string, unknown> = {};
  if (it.description !== undefined) s.description = it.description;
  if (it.variants) {
    s.variants = it.variants;
    s.price = it.price;
  } else if (it.priceSupplied) s.price = it.price;
  if (it.discountPrice !== undefined) s.discountPrice = it.discountPrice;
  if (it.foodType) s.foodType = it.foodType;
  if (isStored(image)) s.image = image;
  if (it.dietary) s.dietary = it.dietary;
  if (it.allergens) s.allergens = it.allergens;
  if (it.spiceLevel !== undefined) s.spicyLevel = it.spiceLevel;
  if (it.bestseller !== undefined) s.isBestseller = it.bestseller;
  if (it.chefSpecial !== undefined) s.isChefSpecial = it.chefSpecial;
  if (it.todaySpecial !== undefined) s.isTodaySpecial = it.todaySpecial;
  if (it.available !== undefined) s.isAvailable = it.available;
  if (it.active !== undefined) s.isActive = it.active;
  if (it.sortOrder !== undefined) s.sortOrder = it.sortOrder;
  if (it.hindiName) s["translations.hi.name"] = it.hindiName;
  if (it.marathiName) s["translations.mr.name"] = it.marathiName;
  return s;
}

function pick(doc: Record<string, unknown>, paths: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const p of paths) {
    let v: unknown = doc;
    for (const part of p.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[part] : undefined;
    out[p] = v === undefined ? null : v;
  }
  return out;
}

type Op = { coll: "categories" | "subcategories" | "menuItems"; op: AnyBulkWriteOperation<Document> };

export interface CommitResult {
  importId: string;
  replayed?: boolean;
  status: MenuImportDoc["status"];
  totals: MenuImportDoc["totals"];
  photos: ReturnType<typeof photoSummary>;
}

export async function commitImport(t: TenantContext, input: CommitInput): Promise<CommitResult> {
  const c = await cols();
  // Idempotency: the same key never imports twice.
  const prior = await c.menuImports.findOne({ restaurantId: t.restaurantId, key: input.key });
  if (prior) return replay(prior);
  const running = await c.menuImports.findOne({ restaurantId: t.restaurantId, status: "running", createdAt: { $gt: new Date(Date.now() - STALE_MS) } });
  if (running) throw new HttpError(409, "Another import for this restaurant is still running. Please wait for it to finish.");

  const mode = input.mode as ImportMode;
  if ((mode === "replace") && !t.isOwner) throw new HttpError(403, "Only the restaurant owner can replace the entire menu");
  if (mode === "replace" && input.confirmReplace.trim().toLowerCase() !== t.restaurant.name.trim().toLowerCase())
    throw new HttpError(400, `Type the restaurant name "${t.restaurant.name}" to confirm replacing the entire menu`);

  const plan = await planImport(t, input);
  if (plan.limitError) throw new HttpError(400, plan.limitError);
  if (plan.summary.missingFoodType && !input.confirmFoodType)
    throw new HttpError(400, `${plan.summary.missingFoodType} dish(es) have no Food Type. Confirm that they should be saved as Veg, or fill in the Food Type.`);
  if (mode === "replace" && plan.summary.invalidRows)
    throw new HttpError(400, `Fix or remove the ${plan.summary.invalidRows} invalid row(s) before replacing the entire menu, so no dish is removed by mistake.`);
  const work = plan.summary.toCreate + plan.summary.toUpdate + plan.summary.toDelete + plan.newCategories.length + plan.newSubcategories.length;
  if (!work) throw new HttpError(400, "Nothing to import: every row is invalid, a duplicate or skipped in this mode.");

  const at = new Date();
  const importId = new ObjectId();
  const ops: Op[] = [];
  const photos: ImportPhoto[] = [];
  const record: MenuImportDoc["changes"] = { created: { categories: [], subcategories: [], items: [] }, updated: [], deleted: { categories: [], subcategories: [], items: [] } };
  const { cats, subs } = plan.existing;
  const stamp = { updatedAt: at, importId };

  // Categories: existing (by name) or new, in file order.
  const catByName = new Map(cats.map((x) => [nameKey(x.name), x._id]));
  const sheetCat = new Map(input.categories.map((x) => [nameKey(x.name), x as RawCategory]));
  const deletedCatIds = new Set(plan.deletions.categories.map((x) => x._id.toHexString()));
  let nextCatOrder = cats.filter((x) => !deletedCatIds.has(x._id.toHexString())).reduce((m, x) => Math.max(m, x.sortOrder + 1), 0);
  const fileCatOrder: string[] = [];
  const addOrder = (name: string) => {
    const k = nameKey(name);
    if (!fileCatOrder.includes(k)) fileCatOrder.push(k);
  };
  input.categories.forEach((x) => addOrder(x.name));
  plan.items.filter((p) => p.status === "create" || p.status === "update").forEach((p) => addOrder(p.item.category));
  const sortOf = (raw: RawCategory | undefined, fallback: number) => {
    const n = Number(raw?.sortOrder);
    return raw?.sortOrder && Number.isInteger(n) && n >= 0 ? n : fallback;
  };
  for (const name of plan.newCategories) {
    const raw = sheetCat.get(nameKey(name));
    const _id = new ObjectId();
    const order = mode === "replace" ? fileCatOrder.indexOf(nameKey(name)) : nextCatOrder++;
    const doc: CategoryDoc = {
      _id, restaurantId: t.restaurantId, name, description: cleanText(raw?.description, 500), translations: translationsFor(cleanText(raw?.hindiName, 200), cleanText(raw?.marathiName, 200)),
      image: null, isActive: parseBool(raw?.active) ?? true, sortOrder: sortOf(raw, order), createdAt: at, deletedAt: null, ...stamp,
    };
    ops.push({ coll: "categories", op: { insertOne: { document: doc } } });
    record.created.categories.push(_id);
    catByName.set(nameKey(name), _id);
  }
  // Existing categories: apply sheet details (and file order when replacing).
  if (mode !== "add") {
    for (const cat of cats) {
      if (deletedCatIds.has(cat._id.toHexString())) continue;
      const raw = sheetCat.get(nameKey(cat.name));
      const set: Record<string, unknown> = {};
      if (raw?.description?.trim()) set.description = cleanText(raw.description, 500);
      const active = parseBool(raw?.active);
      if (active != null) set.isActive = active;
      if (raw?.hindiName?.trim()) set["translations.hi.name"] = cleanText(raw.hindiName, 200);
      if (raw?.marathiName?.trim()) set["translations.mr.name"] = cleanText(raw.marathiName, 200);
      const idx = fileCatOrder.indexOf(nameKey(cat.name));
      if (raw?.sortOrder?.trim()) set.sortOrder = sortOf(raw, cat.sortOrder);
      else if (mode === "replace" && idx >= 0) set.sortOrder = idx;
      if (!Object.keys(set).length || Object.entries(set).every(([k, v]) => JSON.stringify(pick(cat as unknown as Record<string, unknown>, [k])[k]) === JSON.stringify(v))) continue;
      record.updated.push({ coll: "categories", id: cat._id, before: { ...pick(cat as unknown as Record<string, unknown>, Object.keys(set)), importId: cat.importId ?? null } });
      ops.push({ coll: "categories", op: { updateOne: { filter: { _id: cat._id, restaurantId: t.restaurantId }, update: { $set: { ...set, ...stamp } } } } });
    }
  }

  // Subcategories.
  const subByKey = new Map(subs.map((x) => [`${x.categoryId.toHexString()}|${nameKey(x.name)}`, x._id]));
  const sheetSub = new Map(input.subcategories.map((x) => [`${nameKey(x.category)}|${nameKey(x.name)}`, x]));
  const subCount = new Map<string, number>();
  for (const s of subs) subCount.set(s.categoryId.toHexString(), Math.max(subCount.get(s.categoryId.toHexString()) ?? 0, s.sortOrder + 1));
  for (const ns of plan.newSubcategories) {
    const catId = catByName.get(nameKey(ns.category))!;
    const raw = sheetSub.get(`${nameKey(ns.category)}|${nameKey(ns.name)}`);
    const next = subCount.get(catId.toHexString()) ?? 0;
    subCount.set(catId.toHexString(), next + 1);
    const _id = new ObjectId();
    const doc: SubcategoryDoc = {
      _id, restaurantId: t.restaurantId, categoryId: catId, name: ns.name, translations: translationsFor(cleanText(raw?.hindiName, 200), cleanText(raw?.marathiName, 200)),
      isActive: parseBool(raw?.active) ?? true, sortOrder: sortOf(raw, next), createdAt: at, deletedAt: null, ...stamp,
    };
    ops.push({ coll: "subcategories", op: { insertOne: { document: doc } } });
    record.created.subcategories.push(_id);
    subByKey.set(`${catId.toHexString()}|${nameKey(ns.name)}`, _id);
  }

  // Dishes.
  const itemOrder = new Map<string, number>();
  for (const i of plan.existing.items) {
    const k = i.categoryId.toHexString();
    itemOrder.set(k, Math.max(itemOrder.get(k) ?? 0, i.sortOrder + 1));
  }
  const replaceOrder = new Map<string, number>();
  const issues: MenuImportDoc["issues"] = [];
  let created = 0;
  let updated = 0;
  for (const p of plan.items) {
    const it = p.item;
    if (p.status !== "create" && p.status !== "update") {
      issues.push({ row: it.rows[0], category: it.category, name: it.name, status: p.status, message: p.message });
      continue;
    }
    const catId = catByName.get(nameKey(it.category))!;
    const subId = it.subcategory ? subByKey.get(`${catId.toHexString()}|${nameKey(it.subcategory)}`) ?? null : null;
    let fileOrder: number | undefined;
    if (mode === "replace") {
      const k = catId.toHexString();
      fileOrder = replaceOrder.get(k) ?? 0;
      replaceOrder.set(k, fileOrder + 1);
    }
    if (p.status === "create") {
      const k = catId.toHexString();
      const order = it.sortOrder ?? fileOrder ?? itemOrder.get(k) ?? 0;
      if (fileOrder === undefined && it.sortOrder === undefined) itemOrder.set(k, order + 1);
      const _id = new ObjectId();
      const doc: MenuItemDoc = {
        _id, restaurantId: t.restaurantId, categoryId: catId, subcategoryId: subId, name: it.name, description: it.description ?? "",
        translations: translationsFor(it.hindiName, it.marathiName), image: isStored(p.image) ? p.image : null, price: it.price, discountPrice: it.discountPrice ?? null,
        variants: it.variants ?? [], foodType: it.foodType ?? "veg", dietary: it.dietary ?? [], allergens: it.allergens ?? [], spicyLevel: it.spiceLevel ?? 0,
        isBestseller: it.bestseller ?? false, isChefSpecial: it.chefSpecial ?? false, isTodaySpecial: it.todaySpecial ?? false,
        isAvailable: it.available ?? true, isActive: it.active ?? true, sortOrder: order, createdAt: at, deletedAt: null, ...stamp,
      };
      ops.push({ coll: "menuItems", op: { insertOne: { document: doc } } });
      record.created.items.push(_id);
      if (isPending(p.image)) photos.push({ itemId: _id, source: p.image.pending, ref: p.image.ref, status: "pending" });
      created++;
    } else {
      const ex = p.existing!;
      const set = itemSet(it, p.image);
      if (fileOrder !== undefined && it.sortOrder === undefined) set.sortOrder = fileOrder;
      // A photo saved later still belongs to this import, so Undo must be able to put the old photo back.
      const touched = isPending(p.image) ? [...Object.keys(set), "image"] : Object.keys(set);
      record.updated.push({ coll: "menuItems", id: ex._id, before: { ...pick(ex as unknown as Record<string, unknown>, touched), importId: ex.importId ?? null } });
      if (isPending(p.image)) photos.push({ itemId: ex._id, source: p.image.pending, ref: p.image.ref, status: "pending" });
      ops.push({ coll: "menuItems", op: { updateOne: { filter: { _id: ex._id, restaurantId: t.restaurantId, deletedAt: null }, update: { $set: { ...set, ...stamp } } } } });
      updated++;
    }
  }
  const itemRows = new Set(plan.items.flatMap((p) => p.item.rows));
  const invalid = plan.rows.filter((r) => !itemRows.has(r.r));
  for (const r of invalid) {
    const raw = input.rows.find((x) => x.r === r.r);
    issues.push({ row: r.r, category: raw?.v.category ?? "", name: raw?.v.name ?? "", status: r.status, message: r.errors.join("; ") });
  }

  // Replace: soft-delete everything that is not in the file (restorable with Undo).
  for (const [coll, list] of [["menuItems", plan.deletions.items], ["subcategories", plan.deletions.subcategories], ["categories", plan.deletions.categories]] as const) {
    for (const d of list) {
      ops.push({ coll, op: { updateOne: { filter: { _id: d._id, restaurantId: t.restaurantId, deletedAt: null }, update: { $set: { deletedAt: at, ...stamp } } } } });
      record.deleted[coll === "menuItems" ? "items" : coll].push(d._id);
      record.updated.push({ coll, id: d._id, before: { importId: d.importId ?? null } });
    }
  }

  const transactional = await supportsTransactions();
  const totals: MenuImportDoc["totals"] = {
    rows: plan.summary.totalRows, items: plan.items.length, created, updated,
    skipped: plan.items.filter((p) => p.status === "skip" || p.status === "duplicate").length,
    failed: plan.items.filter((p) => p.status === "error").length + invalid.length,
    deleted: plan.deletions.items.length, categoriesCreated: plan.newCategories.length, subcategoriesCreated: plan.newSubcategories.length,
  };
  const doc: MenuImportDoc = {
    _id: importId, restaurantId: t.restaurantId, key: input.key, fileName: input.fileName || "menu", mode, status: "running",
    createdBy: t.user._id, createdByName: t.user.name, at, createdAt: new Date(), finishedAt: null,
    progress: { done: 0, total: ops.length }, totals, issues: issues.slice(0, 5000), changes: record, transactional, hasBackup: mode === "replace",
    photos, useLibrary: input.useLibrary,
  };
  // The record (with everything needed to undo) is saved before any menu data is written.
  try {
    await c.menuImports.insertOne(doc);
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      const again = await c.menuImports.findOne({ restaurantId: t.restaurantId, key: input.key });
      if (again) return replay(again);
    }
    throw e;
  }
  if (mode === "replace") {
    await c.menuImportBackups.insertOne({
      _id: new ObjectId(), importId, restaurantId: t.restaurantId, createdAt: at,
      data: JSON.stringify(menuToJson(t.restaurant.name, plan.existing.cats, plan.existing.subs, plan.existing.items)),
    });
  }

  try {
    await runOps(t, importId, ops, transactional);
    await c.menuImports.updateOne({ _id: importId }, { $set: { status: "completed", finishedAt: new Date(), "progress.done": ops.length } });
    return { importId: importId.toHexString(), status: "completed", totals, photos: photoSummary(photos) };
  } catch (e) {
    console.error("[import] failed", e);
    const message = transactional ? "The import failed and nothing was changed. Please try again." : "The import stopped part-way. Use Undo in Import History to remove the part that was saved.";
    await c.menuImports.updateOne({ _id: importId }, { $set: { status: "failed", finishedAt: new Date(), error: message } });
    throw new HttpError(500, message);
  }
}

function replay(prior: MenuImportDoc): CommitResult {
  if (prior.status === "running") throw new HttpError(409, "This import is still running. Please wait.");
  if (prior.status === "failed") throw new HttpError(409, prior.error || "This import failed. Start the import again.");
  return { importId: prior._id.toHexString(), replayed: true, status: prior.status, totals: prior.totals, photos: photoSummary(prior.photos ?? []) };
}

/** Counts of an import's photos, and the file names still waiting for their upload. */
export function photoSummary(photos: ImportPhoto[]) {
  const open = (x: ImportPhoto) => x.status === "pending" || x.status === "working";
  return {
    total: photos.length,
    done: photos.filter((x) => x.status === "done").length,
    failed: photos.filter((x) => x.status === "failed").length,
    links: photos.filter((x) => x.source === "url" && open(x)).length,
    files: [...new Set(photos.filter((x) => x.source === "file" && open(x)).map((x) => x.ref))],
  };
}

async function runOps(t: TenantContext, importId: ObjectId, ops: Op[], transactional: boolean) {
  const c = await cols();
  const collections: Record<Op["coll"], Collection<Document>> = {
    categories: c.categories as unknown as Collection<Document>,
    subcategories: c.subcategories as unknown as Collection<Document>,
    menuItems: c.menuItems as unknown as Collection<Document>,
  };
  const exec = async (session?: ClientSession) => {
    // Categories first, then subcategories, then dishes, so links always point to saved records.
    for (const coll of ["categories", "subcategories", "menuItems"] as const) {
      const list = ops.filter((o) => o.coll === coll).map((o) => o.op);
      for (let i = 0; i < list.length; i += BATCH) {
        await collections[coll].bulkWrite(list.slice(i, i + BATCH), { ordered: true, session });
        await c.menuImports.updateOne({ _id: importId }, { $inc: { "progress.done": Math.min(BATCH, list.length - i) } });
      }
    }
  };
  if (!transactional) return exec();
  const client = await getClient();
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      await c.menuImports.updateOne({ _id: importId }, { $set: { "progress.done": 0 } });
      await exec(session);
    });
  } finally {
    await session.endSession();
  }
}

// ---------- undo ----------

export async function undoImport(t: TenantContext, id: ObjectId, byName: string) {
  const c = await cols();
  const imp = await c.menuImports.findOneAndUpdate(
    { _id: id, restaurantId: t.restaurantId, status: { $in: ["completed", "failed"] } },
    { $set: { status: "running" as const } },
    { returnDocument: "before" },
  );
  if (!imp) {
    const exists = await c.menuImports.findOne({ _id: id, restaurantId: t.restaurantId });
    if (!exists) throw new HttpError(404, "Import not found");
    throw new HttpError(409, exists.status === "undone" ? "This import was already undone" : "This import is still running");
  }
  const now = new Date();
  const own = { restaurantId: t.restaurantId, importId: imp._id, updatedAt: imp.at };
  let removed = 0;
  let restored = 0;
  let kept = 0;
  try {
    // 1. Dishes this import created: removed unless someone edited them afterwards.
    const ids = imp.changes.created.items;
    if (ids.length) {
      const r = await c.menuItems.updateMany({ _id: { $in: ids }, deletedAt: null, ...own }, { $set: { deletedAt: now, updatedAt: now, importId: null } });
      removed += r.modifiedCount;
      kept += ids.length - r.modifiedCount;
    }
    // 2. Updated or deleted records go back to how they were, unless changed again since.
    for (const u of imp.changes.updated) {
      const coll = c[u.coll] as unknown as Collection<Document>;
      const wasDeleted = imp.changes.deleted[u.coll === "menuItems" ? "items" : u.coll].some((x) => x.equals(u.id));
      const set: Record<string, unknown> = { ...u.before, updatedAt: now, importId: null };
      if (wasDeleted) set.deletedAt = null;
      const r = await coll.updateOne({ _id: u.id, ...own }, { $set: set });
      if (r.modifiedCount) restored++;
      else kept++;
    }
    // 3. Subcategories and categories this import created: removed if unchanged and now empty.
    for (const [coll, list] of [["subcategories", imp.changes.created.subcategories], ["categories", imp.changes.created.categories]] as const) {
      for (const cid of list) {
        const field = coll === "subcategories" ? "subcategoryId" : "categoryId";
        const inUse = await c.menuItems.countDocuments({ restaurantId: t.restaurantId, [field]: cid, deletedAt: null }, { limit: 1 });
        const childSubs = coll === "categories" ? await c.subcategories.countDocuments({ restaurantId: t.restaurantId, categoryId: cid, deletedAt: null }, { limit: 1 }) : 0;
        if (inUse || childSubs) {
          kept++;
          continue;
        }
        const r = await (c[coll] as unknown as Collection<Document>).updateOne({ _id: cid, deletedAt: null, ...own }, { $set: { deletedAt: now, updatedAt: now, importId: null } });
        if (r.modifiedCount) removed++;
        else kept++;
      }
    }
  } catch (e) {
    await c.menuImports.updateOne({ _id: imp._id }, { $set: { status: imp.status } });
    throw e;
  }
  const undoResult = { removed, restored, kept };
  await c.menuImports.updateOne({ _id: imp._id }, { $set: { status: "undone", undoneAt: now, undoneByName: byName, undoResult } });
  return undoResult;
}

// ---------- history ----------

export function publicImport(d: MenuImportDoc, restaurantName: string) {
  const stale = d.status === "running" && Date.now() - d.createdAt.getTime() > STALE_MS;
  return {
    id: d._id.toHexString(), fileName: d.fileName, mode: d.mode, modeLabel: modeLabel(d.mode), status: stale ? ("failed" as const) : d.status,
    createdAt: d.createdAt, finishedAt: d.finishedAt, createdByName: d.createdByName, restaurant: restaurantName, progress: d.progress, totals: d.totals,
    photos: photoSummary(d.photos ?? []),
    issues: d.issues.length + (d.photos ?? []).filter((p) => p.status === "failed").length, error: stale ? "The import was interrupted. Use Undo to remove anything it saved." : d.error ?? null, hasBackup: d.hasBackup,
    undoneAt: d.undoneAt ?? null, undoneByName: d.undoneByName ?? null, undoResult: d.undoResult ?? null,
    canUndo: d.status === "completed" || (d.status === "failed" && !d.transactional) || stale,
  };
}

export async function listImports(t: TenantContext) {
  const c = await cols();
  const docs = await c.menuImports.find({ restaurantId: t.restaurantId }, { projection: { changes: 0, issues: 0 } }).sort({ createdAt: -1 }).limit(50).toArray();
  const issueCounts = await c.menuImports.aggregate<{ _id: ObjectId; n: number }>([{ $match: { _id: { $in: docs.map((d) => d._id) } } }, { $project: { n: { $size: "$issues" } } }]).toArray();
  const n = new Map(issueCounts.map((x) => [x._id.toHexString(), x.n]));
  return docs.map((d) => ({ ...publicImport({ ...d, issues: [] } as MenuImportDoc, t.restaurant.name), issues: (n.get(d._id.toHexString()) ?? 0) + (d.photos ?? []).filter((p) => p.status === "failed").length }));
}

export async function getImport(t: TenantContext, id: ObjectId) {
  const c = await cols();
  const d = await c.menuImports.findOne({ _id: id, restaurantId: t.restaurantId });
  if (!d) throw new HttpError(404, "Import not found");
  return d;
}
