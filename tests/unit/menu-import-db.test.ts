/**
 * Import engine against a real MongoDB (skipped when none is running on 127.0.0.1:27017).
 * Uses its own throwaway database.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Collection, MongoClient, ObjectId } from "mongodb";
import type { TenantContext } from "@/lib/auth/guards";
import type { RawRow } from "@/lib/menu-import/fields";

const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017";
const DB = `skqr_import_test_${Date.now()}`;
let up = false;
try {
  const c = await MongoClient.connect(URI, { serverSelectionTimeoutMS: 1500 });
  await c.close();
  up = true;
} catch {
  up = false;
}
process.env.MONGODB_URI = URI;
process.env.MONGODB_DB = DB;
process.env.AUTH_SECRET = "unit-test-secret-value-that-is-long-enough-0123";

const engine = await import("@/lib/menu-import/engine");
const photosMod = await import("@/lib/menu-import/photos");
const sharp = (await import("sharp")).default;
const { cols } = await import("@/lib/db");

const LIMITS = { maxCategories: 100, maxItems: 1000, maxStaff: 10, maxTables: 100, brandedQr: true, multilingual: true, analytics: true, importExport: true };
function tenant(name: string, opts: { owner?: boolean; perms?: string[] } = {}): TenantContext {
  const restaurantId = new ObjectId();
  const owner = opts.owner ?? true;
  return {
    restaurantId,
    restaurant: { _id: restaurantId, name, slug: name.toLowerCase().replace(/\W+/g, "-") },
    user: { _id: new ObjectId(), name: `${name} user`, role: owner ? "RESTAURANT_OWNER" : "RESTAURANT_STAFF", permissions: opts.perms ?? [] },
    isOwner: owner,
    can: (p: string) => owner || (opts.perms ?? []).includes(p),
    limits: LIMITS,
    readOnlyReason: null,
  } as unknown as TenantContext;
}
let n = 0;
const key = () => `test-key-${Date.now()}-${n++}`;
const row = (r: number, category: string, name: string, price: string, extra: RawRow["v"] = {}): RawRow => ({ r, v: { category, name, price, foodType: "Veg", ...extra } });
const run = (t: TenantContext, rows: RawRow[], mode: "add" | "update" | "upsert" | "replace" = "add", extra: Record<string, unknown> = {}) =>
  engine.commitImport(t, engine.commitSchema.parse({ rows, mode, key: key(), fileName: "test.xlsx", ...extra }));
const items = async (t: TenantContext) => (await cols()).menuItems.find({ restaurantId: t.restaurantId, deletedAt: null }).sort({ sortOrder: 1 }).toArray();
const catsOf = async (t: TenantContext) => (await cols()).categories.find({ restaurantId: t.restaurantId, deletedAt: null }).sort({ sortOrder: 1 }).toArray();

describe.skipIf(!up)("menu import engine (MongoDB)", () => {
  beforeAll(async () => {
    await cols();
  });
  afterAll(async () => {
    const { db } = await cols();
    await db.dropDatabase();
    const { getClient } = await import("@/lib/db");
    await (await getClient()).close();
  });

  it("creates categories, subcategories and dishes in file order, with variants", async () => {
    const t = tenant("Lavish");
    const res = await run(t, [
      row(2, "Morning Breakfast", "Aloo Poha", "60/-", { subcategory: "Indian" }),
      row(3, "Grilled Box", "Veg Club Sandwich", "", { variantName: "Toasted", variantPrice: "170" }),
      row(4, "Grilled Box", "Veg Club Sandwich", "", { variantName: "Grilled", variantPrice: "170" }),
      row(5, "Morning Breakfast", "Veg Club Sandwich", "160"),
      row(6, "Main Course", "Malai Kofta", "340"),
      row(7, "Jain Main Course", "Malai Kofta", "350"),
    ]);
    expect(res.status).toBe("completed");
    expect(res.totals).toMatchObject({ created: 5, categoriesCreated: 4, subcategoriesCreated: 1 });
    expect((await catsOf(t)).map((c) => c.name)).toEqual(["Morning Breakfast", "Grilled Box", "Main Course", "Jain Main Course"]);
    const all = await items(t);
    const club = all.find((i) => i.name === "Veg Club Sandwich" && i.variants.length)!;
    expect(club.variants.map((v) => v.name)).toEqual(["Toasted", "Grilled"]);
    expect(all.filter((i) => i.name === "Malai Kofta").map((i) => i.price).sort()).toEqual([340, 350]);
    expect(all.every((i) => i.restaurantId.equals(t.restaurantId))).toBe(true);
  });

  it("never imports twice for the same key, and Add mode skips existing dishes", async () => {
    const t = tenant("Twice");
    const input = engine.commitSchema.parse({ rows: [row(2, "Soup", "Manchow", "160")], mode: "add", key: key(), fileName: "a.csv" });
    const a = await engine.commitImport(t, input);
    const b = await engine.commitImport(t, input);
    expect(b.replayed).toBe(true);
    expect(b.importId).toBe(a.importId);
    const again = await run(t, [row(2, "Soup", "Manchow", "999"), row(3, "Soup", "Hot & Sour", "160")]);
    expect(again.totals).toMatchObject({ created: 1, skipped: 1 });
    expect((await items(t)).find((i) => i.name === "Manchow")!.price).toBe(160);
  });

  it("Update mode changes only supplied fields and only existing dishes", async () => {
    const t = tenant("Upd");
    await run(t, [row(2, "Dal", "Dal Tadka", "210", { description: "Yellow dal", bestseller: "Yes" })]);
    const res = await run(t, [{ r: 2, v: { category: "dal", name: "DAL TADKA", price: "220" } }, row(3, "Dal", "Dal Fry", "190")], "update");
    expect(res.totals).toMatchObject({ updated: 1, created: 0, skipped: 1 });
    const d = (await items(t)).find((i) => i.name === "Dal Tadka")!;
    expect(d).toMatchObject({ price: 220, description: "Yellow dal", isBestseller: true });
  });

  it("requires confirmation for missing food types", async () => {
    const t = tenant("Food");
    await expect(run(t, [{ r: 2, v: { category: "Rice", name: "Jeera Rice", price: "190" } }])).rejects.toThrow(/Food Type/);
    const ok = await run(t, [{ r: 2, v: { category: "Rice", name: "Jeera Rice", price: "190" } }], "add", { confirmFoodType: true });
    expect(ok.totals.created).toBe(1);
  });

  it("staff without category permission cannot create categories", async () => {
    const t = tenant("Staff", { owner: false, perms: ["menu.edit"] });
    const plan = await engine.planImport(t, engine.importInputSchema.parse({ rows: [row(2, "New Cat", "Dish", "10")] }));
    expect(plan.rows[0]).toMatchObject({ status: "error" });
    expect(plan.rows[0].errors.join()).toMatch(/permission/);
    await expect(run(t, [row(2, "New Cat", "Dish", "10")], "replace", { confirmReplace: "Staff" })).rejects.toThrow(/owner/);
  });

  it("undo removes created dishes, restores updated ones and keeps later edits", async () => {
    const t = tenant("Undo");
    await run(t, [row(2, "Starters", "Paneer Tikka", "290"), row(3, "Starters", "Hara Bhara Kabab", "290")]);
    const imp = await run(t, [row(2, "Starters", "Paneer Tikka", "300"), row(3, "Starters", "Aloo Tikki", "290"), row(4, "Fries", "French Fries", "170"), row(5, "Fries", "Peri Peri Fries", "190")], "upsert");
    const c = await cols();
    // Someone edits one of the imported dishes afterwards: undo must not overwrite it.
    await c.menuItems.updateOne({ restaurantId: t.restaurantId, name: "Peri Peri Fries" }, { $set: { price: 199, updatedAt: new Date() } });
    const other = tenant("Other");
    await expect(engine.undoImport(other, new ObjectId(imp.importId), "x")).rejects.toThrow(/not found/);
    const u = await engine.undoImport(t, new ObjectId(imp.importId), "Owner");
    expect(u).toMatchObject({ removed: 2, restored: 1 });
    expect(u.kept).toBeGreaterThanOrEqual(2); // edited dish + its category
    const names = (await items(t)).map((i) => [i.name, i.price]);
    expect(names).toEqual(expect.arrayContaining([["Paneer Tikka", 290], ["Hara Bhara Kabab", 290], ["Peri Peri Fries", 199]]));
    expect(names.map((x) => x[0])).not.toContain("Aloo Tikki");
    await expect(engine.undoImport(t, new ObjectId(imp.importId), "Owner")).rejects.toThrow(/already undone/);
  });

  it("replace needs the restaurant name and no invalid rows; undo brings the old menu back", async () => {
    const t = tenant("Replace Me");
    await run(t, [row(2, "Soup", "Manchow", "160"), row(3, "Soup", "Hot & Sour", "160"), row(4, "Old Cat", "Old Dish", "50")]);
    const next = [row(2, "Soup", "Manchow", "170"), row(3, "Rice", "Veg Biryani", "310")];
    await expect(run(t, next, "replace", { confirmReplace: "wrong" })).rejects.toThrow(/Type the restaurant name/);
    await expect(run(t, [...next, row(4, "", "Broken", "x")], "replace", { confirmReplace: "replace me" })).rejects.toThrow(/invalid row/);
    const r = await run(t, next, "replace", { confirmReplace: "replace me" });
    expect(r.totals).toMatchObject({ created: 1, updated: 1, deleted: 2 });
    expect((await items(t)).map((i) => i.name).sort()).toEqual(["Manchow", "Veg Biryani"]);
    expect((await catsOf(t)).map((x) => x.name)).toEqual(["Soup", "Rice"]);
    const c = await cols();
    expect(await c.menuImportBackups.countDocuments({ importId: new ObjectId(r.importId) })).toBe(1);
    await engine.undoImport(t, new ObjectId(r.importId), "Owner");
    expect((await items(t)).map((i) => [i.name, i.price]).sort()).toEqual([["Hot & Sour", 160], ["Manchow", 160], ["Old Dish", 50]]);
    expect((await catsOf(t)).map((x) => x.name).sort()).toEqual(["Old Cat", "Soup"]);
  });

  it("an interrupted import can be undone, and never touches another restaurant", async () => {
    const a = tenant("Alpha");
    const b = tenant("Beta");
    await run(a, [row(2, "Soup", "Alpha Soup", "100")]);
    const orig = Collection.prototype.bulkWrite;
    let calls = 0;
    const spy = vi.spyOn(Collection.prototype, "bulkWrite").mockImplementation(function (this: Collection, ...args: Parameters<typeof orig>) {
      if (++calls === 3) throw new Error("network dropped");
      return orig.apply(this, args);
    });
    const rows = Array.from({ length: 450 }, (_, i) => row(i + 2, "Bulk", `Dish ${i}`, String(100 + i)));
    await expect(run(b, rows)).rejects.toThrow(/stopped part-way/);
    spy.mockRestore();
    const c = await cols();
    const failed = await c.menuImports.findOne({ restaurantId: b.restaurantId, status: "failed" });
    expect(failed).toBeTruthy();
    expect((await items(b)).length).toBe(400); // first batch saved, second failed
    const u = await engine.undoImport(b, failed!._id, "Owner");
    expect(u.removed).toBe(401); // 400 dishes + the category
    expect(await items(b)).toHaveLength(0);
    expect((await items(a)).map((i) => i.name)).toEqual(["Alpha Soup"]);
  });

  it("saves photo files and link photos after the import, and undo puts the old photo back", async () => {
    const t = tenant("Photos");
    await run(t, [row(2, "Dal", "Dal Tadka", "210")]);
    const c = await cols();
    const old = { url: "/api/media/0123456789abcdef01234567", provider: "mongo" as const };
    await c.menuItems.updateOne({ restaurantId: t.restaurantId, name: "Dal Tadka" }, { $set: { image: old } });

    const rows = [
      row(2, "Dal", "Dal Tadka", "220", { imageUrl: "dal.jpg" }),
      row(3, "Paneer", "Paneer Tikka", "290", { imageUrl: "https://127.0.0.1/paneer.jpg" }),
      row(4, "Bread", "Tandoori Roti", "35", { imageUrl: "Roti.PNG" }),
      row(5, "Bread", "Butter Roti", "45", { imageUrl: "dal.jpg" }),
    ];
    const plan = await engine.planImport(t, engine.importInputSchema.parse({ rows, mode: "upsert" }));
    expect(plan.photos).toEqual({ links: 1, files: ["dal.jpg", "Roti.PNG"], skipped: 0, skippedExisting: 0, library: 0, inLibrary: [] });
    // "Add new dishes only" leaves Dal Tadka alone, so its photo is reported as skipped.
    const addPlan = await engine.planImport(t, engine.importInputSchema.parse({ rows, mode: "add" }));
    expect(addPlan.photos).toMatchObject({ skipped: 1, skippedExisting: 1 });
    const res = await run(t, rows, "upsert");
    expect(res.photos).toMatchObject({ total: 4, done: 0, links: 1, files: ["dal.jpg", "Roti.PNG"] });
    // The old photo stays until the new one is saved.
    expect((await items(t)).find((i) => i.name === "Dal Tadka")!.image).toEqual(old);

    const id = new ObjectId(res.importId);
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#e0a030" } }).png().toBuffer();
    const afterFile = await photosMod.attachFilePhoto(t, id, "DAL.JPG", png);
    expect(afterFile).toMatchObject({ done: 2, files: ["Roti.PNG"] });
    await expect(photosMod.attachFilePhoto(t, id, "unknown.jpg", png)).rejects.toThrow(/No dish/);
    await expect(photosMod.attachFilePhoto(t, id, "Roti.PNG", Buffer.from("not an image at all"))).rejects.toThrow(/JPG, PNG or WebP/);
    const skipped = await photosMod.skipMissingFiles(t, id, ["Roti.PNG"]);
    expect(skipped.files).toEqual([]);
    const linked = await photosMod.processLinkPhotos(t, id);
    expect(linked).toMatchObject({ total: 4, done: 2, failed: 2, links: 0 });
    const doc = await c.menuImports.findOne({ _id: id });
    expect(doc!.photos!.find((x) => x.source === "url")!.error).toMatch(/private/);

    const now = await items(t);
    const dal = now.find((i) => i.name === "Dal Tadka")!;
    expect(dal.image?.url).toMatch(/^\/api\/media\/[a-f\d]{24}$/);
    expect(now.find((i) => i.name === "Butter Roti")!.image?.url).toBe(dal.image?.url);
    expect(now.find((i) => i.name === "Tandoori Roti")!.image).toBeNull();
    // Other restaurants cannot touch this import's photos.
    await expect(photosMod.attachFilePhoto(tenant("Intruder"), id, "dal.jpg", png)).rejects.toThrow(/not found/);

    const u = await engine.undoImport(t, id, "Owner");
    expect(u.restored).toBe(1);
    const back = await items(t);
    expect(back.map((i) => i.name)).toEqual(["Dal Tadka"]);
    expect(back[0].image).toEqual(old);
    await expect(photosMod.processLinkPhotos(t, id)).rejects.toThrow(/undone/);
  });

  it("keeps plan limits", async () => {
    const t = tenant("Small");
    (t as unknown as { limits: typeof LIMITS }).limits = { ...LIMITS, maxItems: 2 };
    await expect(run(t, [row(2, "A", "1", "1"), row(3, "A", "2", "1"), row(4, "A", "3", "1")])).rejects.toThrow(/allows 2/);
  });

  it("shares one restaurant's dish photos with others through the photo library", async () => {
    const lib = await import("@/lib/photo-library");
    expect(lib.libraryKey("Paneer Tikka")).toBe(lib.libraryKey("paneer-tikka.JPG"));
    expect(lib.libraryKey("Dal Fry / Dal Jeera")).toBe("dal-fry-dal-jeera");
    expect(lib.libraryKey("Shakes & Frappe")).toBe("shakes-and-frappe");

    // Restaurant A has photos.
    const a = tenant("LibA");
    await run(a, [row(2, "Starters", "Lib Paneer Tikka", "290"), row(3, "Starters", "Lib Veg Roll", "260"), row(4, "Dal", "Lib Dal Tadka", "210")]);
    const c = await cols();
    const pic = { url: "/api/media/0123456789abcdef0123abcd", provider: "mongo" as const };
    await c.menuItems.updateMany({ restaurantId: a.restaurantId, name: { $in: ["Lib Paneer Tikka", "Lib Dal Tadka"] } }, { $set: { image: pic } });
    const admin = new ObjectId();
    expect(await lib.addFromRestaurant(a.restaurantId, admin)).toMatchObject({ added: 2, skipped: 0, dishesWithPhotos: 2 });
    expect(await lib.addFromRestaurant(a.restaurantId, admin)).toMatchObject({ added: 0, skipped: 2 });
    expect((await lib.searchLibrary("paneer tikka")).photos.map((p) => p.name)).toContain("Lib Paneer Tikka");

    // Restaurant B imports the same dish names without photos: they come from the library.
    const b = tenant("LibB");
    const rows = [row(2, "Main", "Lib Paneer Tikka", "300"), row(3, "Main", "Lib Veg Roll", "250"), row(4, "Main", "Lib Kachori", "40", { imageUrl: "lib-dal-tadka.jpg" })];
    const plan = await engine.planImport(b, engine.importInputSchema.parse({ rows, mode: "upsert" }));
    expect(plan.photos).toMatchObject({ library: 1, inLibrary: ["lib-dal-tadka.jpg"], files: ["lib-dal-tadka.jpg"] });
    const off = await engine.planImport(b, engine.importInputSchema.parse({ rows, mode: "upsert", useLibrary: false }));
    expect(off.photos).toMatchObject({ library: 0, inLibrary: [] });

    const res = await run(b, rows, "upsert");
    let list = await items(b);
    expect(list.find((i) => i.name === "Lib Paneer Tikka")!.image).toEqual(pic);
    expect(list.find((i) => i.name === "Lib Veg Roll")!.image).toBeNull();
    // The photo file named in the sheet was not chosen: the library photo of that name is used instead.
    const after = await photosMod.skipMissingFiles(b, new ObjectId(res.importId), ["lib-dal-tadka.jpg"]);
    expect(after).toMatchObject({ done: 1, failed: 0 });
    list = await items(b);
    expect(list.find((i) => i.name === "Lib Kachori")!.image).toEqual(pic);

    // An existing photo is never replaced by the library.
    const own = { url: "/api/media/0123456789abcdef0123ffff", provider: "mongo" as const };
    await c.menuItems.updateOne({ restaurantId: b.restaurantId, name: "Lib Paneer Tikka" }, { $set: { image: own, importId: null } });
    const again = await engine.planImport(b, engine.importInputSchema.parse({ rows: [row(2, "Main", "Lib Paneer Tikka", "310")], mode: "update" }));
    expect(again.photos.library).toBe(0);

    // Undo puts the dishes back as they were (no library photo left behind).
    const other = tenant("LibC");
    const r2 = await run(other, [row(2, "Main", "Lib Paneer Tikka", "300")]);
    expect((await items(other))[0].image).toEqual(pic);
    await engine.undoImport(other, new ObjectId(r2.importId), "Test");
    expect(await items(other)).toHaveLength(0);

    // Renaming and removing.
    const p = (await lib.searchLibrary("Lib Dal")).photos[0];
    await lib.renamePhoto(new ObjectId(p.id), "Lib Dal Fry");
    await expect(lib.renamePhoto(new ObjectId(p.id), "Lib Paneer Tikka")).rejects.toThrow(/already has/);
    await lib.removePhoto(new ObjectId(p.id));
    expect((await lib.searchLibrary("Lib Dal")).total).toBe(0);
  });
});
