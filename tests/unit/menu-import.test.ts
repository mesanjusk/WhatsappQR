import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import path from "node:path";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "@/lib/excel";
import { applyMapping, autoMap, buildItems, checkRow, imageUrlKind, parsePrice, type FieldKey } from "@/lib/menu-import/fields";
import { directPhotoUrl, downloadPhoto, isPrivateAddress } from "@/lib/menu-import/photos";
import { decodeUpload, parseImport } from "@/lib/menu-import/parse";
import { inspectXlsxZip } from "@/lib/menu-import/zip-guard";
import { buildMenuWorkbook, menuCsv, SAMPLE, sampleJson } from "@/lib/menu-import/export";

const file = (name: string, data: Buffer | string) => ({ name, data: Buffer.isBuffer(data) ? data : Buffer.from(data) });
const rowsOf = (headers: string[], rows: string[][]) => applyMapping(rows, autoMap(headers));

describe("prices and values", () => {
  it("understands Indian price formats", () => {
    expect(parsePrice("₹1,250")).toBe(1250);
    expect(parsePrice("Rs. 120/-")).toBe(120);
    expect(parsePrice("60/-")).toBe(60);
    expect(parsePrice("1,20,000")).toBe(120000);
    expect(parsePrice(" 99.50 ")).toBe(99.5);
    expect(parsePrice("₹ 75")).toBe(75);
    expect(parsePrice("")).toBeNull();
    expect(Number.isNaN(parsePrice("free"))).toBe(true);
  });
  it("rejects bad values and flags missing food type", () => {
    const bad = checkRow({ r: 2, v: { category: "Soup", name: "X", price: "-5", foodType: "Chicken-ish", available: "maybe" } });
    expect(bad.row).toBeNull();
    expect(bad.errors.join()).toMatch(/negative/);
    expect(bad.errors.join()).toMatch(/Food Type/);
    expect(bad.errors.join()).toMatch(/Available/);
    const missing = checkRow({ r: 3, v: { category: "Soup", name: "Tomato", price: "160" } });
    expect(missing.row).not.toBeNull();
    expect(missing.warnings.join()).toMatch(/Food Type missing/);
    expect(checkRow({ r: 4, v: { category: "S", name: "D", price: "100", discountPrice: "120" } }).errors.join()).toMatch(/lower/);
    expect(checkRow({ r: 5, v: { category: "S", price: "100" } }).errors).toContain("Item Name is required");
    expect(checkRow({ r: 6, v: { category: "S", name: "D" } }).errors).toContain("Price is required");
  });
  it("keeps Hindi and Marathi text and strips the export formula guard", () => {
    const r = checkRow({ r: 2, v: { category: "नाश्ता", name: "'=Poha", price: "60", foodType: "शाकाहारी", marathiName: "पोहे" } });
    expect(r.row).toMatchObject({ category: "नाश्ता", name: "=Poha", foodType: "veg", marathiName: "पोहे" });
  });
  it("accepts photos as https links, photo file names or SK QR Menu photos", () => {
    const img = (imageUrl: string) => checkRow({ r: 2, v: { category: "A", name: "B", price: "1", imageUrl } });
    expect(imageUrlKind("https://menu.sanjusk.in/api/media/0123456789abcdef01234567")).toBe("media");
    expect(imageUrlKind("https://res.cloudinary.com/demo/image/upload/v1/x.jpg")).toBe("cloudinary");
    expect(imageUrlKind("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")).toBe("web");
    expect(imageUrlKind("Aloo Poha.JPG")).toBe("file");
    expect(imageUrlKind("photos/aloo.jpg")).toBe("other");
    expect(imageUrlKind("aloo.gif")).toBe("other");
    expect(img("https://example.com/x.png").row?.imageUrl).toBe("https://example.com/x.png");
    expect(img("paneer-tikka.webp").row?.imageUrl).toBe("paneer-tikka.webp");
    expect(img("http://example.com/x.png").warnings.join()).toMatch(/https/);
    expect(img("not a photo").warnings.join()).toMatch(/Image skipped/);
    expect(img("not a photo").row?.imageUrl).toBeUndefined();
  });
});

describe("column mapping", () => {
  it("matches flexible, case-insensitive column names", () => {
    const m = autoMap(["Sr No", "MENU SECTION", "Dish Name", "Rate (₹)", "Veg/Non-Veg", "Chef's Special", "Today's Special", "Size", "Size Price"]);
    expect(m).toMatchObject({ category: 1, name: 2, price: 3, foodType: 4, chefSpecial: 5, todaySpecial: 6, variantName: 7, variantPrice: 8 });
    expect(m.subcategory).toBe(-1);
  });
});

describe("grouping into dishes", () => {
  const headers = ["Category", "Subcategory", "Item Name", "Price", "Food Type", "Variant Name", "Variant Price"];
  it("merges variant rows, keeps file order and allows the same dish in two categories", () => {
    const { items, results } = buildItems(rowsOf(headers, [
      ["Grilled Box", "", "Veg Club Sandwich", "", "Veg", "Toasted", "170"],
      ["Grilled Box", "", "Veg Club Sandwich", "", "Veg", "Grilled", "180"],
      ["Morning Breakfast", "", "Veg Club Sandwich", "160", "Veg", "", ""],
      ["Main Course", "", "Malai Kofta", "340", "Veg", "", ""],
      ["Jain Main Course", "", "Malai Kofta", "350", "Veg", "", ""],
      ["Main Course", "", "malai  kofta", "345", "Veg", "", ""],
      ["Grilled Box", "", "Veg Club Sandwich", "", "Veg", "toasted", "175"],
    ]));
    expect(items.map((i) => [i.category, i.name, i.price])).toEqual([
      ["Grilled Box", "Veg Club Sandwich", 170],
      ["Morning Breakfast", "Veg Club Sandwich", 160],
      ["Main Course", "Malai Kofta", 340],
      ["Jain Main Course", "Malai Kofta", 350],
    ]);
    expect(items[0].variants).toEqual([{ name: "Toasted", price: 170, discountPrice: null }, { name: "Grilled", price: 180, discountPrice: null }]);
    expect(results[5].errors[0]).toMatch(/Duplicate of row 5/);
    expect(results[6].errors[0]).toMatch(/Duplicate of row 2/);
  });
  it("supports the older Half/Full price columns", () => {
    const { items } = buildItems(rowsOf(["Category", "Item Name", "Half Price", "Full Price"], [["Main", "Dal Tadka", "120", "210"]]));
    expect(items[0]).toMatchObject({ price: 120, variants: [{ name: "Half", price: 120 }, { name: "Full", price: 210 }] });
  });
});

describe("file reading", () => {
  it("reads CSV with quotes, BOM and Unicode", async () => {
    const csv = "\uFEFFCategory,Item Name,Price,Description\r\nSoup,\"Lemon, Coriander\",150,\"He said \"\"hot\"\"\"\r\nनाश्ता,पोहा,60,\r\n";
    expect(parseCsv(csv)[1]).toEqual(["Soup", "Lemon, Coriander", "150", 'He said "hot"']);
    const p = await parseImport([file("menu.csv", csv)]);
    expect(p.headers).toEqual(["Category", "Item Name", "Price", "Description"]);
    expect(p.rows[1][1]).toBe("पोहा");
  });

  it("reads all sheets of the template workbook and never runs formulas", async () => {
    const buf = await buildMenuWorkbook(SAMPLE, { title: "t", template: true });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Menu Items", "Categories", "Subcategories", "Instructions"]);
    const ws = wb.getWorksheet("Menu Items")!;
    ws.getCell("C3").value = { formula: "HYPERLINK(\"http://x\",\"Click\")", result: "Aloo Paratha" };
    const p = await parseImport([file("t.xlsx", Buffer.from(await wb.xlsx.writeBuffer()))]);
    expect(p.headers[0]).toBe("Category");
    expect(p.rows[1][2]).toBe("Aloo Paratha");
    expect(p.categories.find((c) => c.name === "Breakfast")?.description).toMatch(/08:00/);
    expect(p.subcategories.length).toBe(5);
    const { items } = buildItems(applyMapping(p.rows, autoMap(p.headers), p.firstRow));
    expect(items).toHaveLength(8); // 9 rows, the club sandwich has two variants
  });

  it("reads legacy .xls (Excel 97-2003) including Hindi text and long string tables", async () => {
    const p = await parseImport([file("menu.xls", readFileSync(path.join(__dirname, "../fixtures/menu-legacy.xls")))]);
    expect(p.kinds).toEqual(["xls"]);
    expect(p.headers.slice(0, 4)).toEqual(["Category", "Subcategory", "Item Name", "Price"]);
    expect(p.rows[0]).toEqual(["Breakfast", "Indian", "Aloo Poha", "60", "Veg", "", "", "आलू पोहा"]);
    expect(p.rows[3][3]).toBe("65.5");
    expect(p.rows[4 + 1499][2]).toBe("Dish number 1499 special plain 10493");
    expect(p.rows[4 + 1497][2]).toBe("Dish number 1497 special मसाला 10479");
    const { items } = buildItems(applyMapping(p.rows, autoMap(p.headers), p.firstRow));
    expect(items).toHaveLength(1503);
  });

  it("reads JSON templates and linked categories.json + menuItems.json (Extended JSON)", async () => {
    const p1 = await parseImport([file("menu.json", JSON.stringify(sampleJson()))]);
    const m1 = autoMap(p1.headers);
    expect(buildItems(applyMapping(p1.rows, m1, p1.firstRow)).items).toHaveLength(8);

    const foreign = "aaaaaaaaaaaaaaaaaaaaaaaa";
    const cats = [{ _id: { $oid: "64b000000000000000000001" }, restaurantId: { $oid: foreign }, name: "Soup", description: "", sortOrder: 0, isActive: true, translations: {} }];
    const items = [
      { _id: { $oid: "64b0000000000000000000a1" }, restaurantId: { $oid: foreign }, categoryId: { $oid: "64b000000000000000000001" }, subcategoryId: null, name: "Manchow", price: { $numberInt: "160" }, variants: [], foodType: "veg", isAvailable: true, deletedAt: null },
      { _id: { $oid: "64b0000000000000000000a2" }, restaurantId: { $oid: foreign }, categoryId: { $oid: "64b000000000000000000001" }, subcategoryId: null, name: "Old", price: 10, variants: [], foodType: "veg", deletedAt: { $date: "2024-01-01T00:00:00Z" } },
    ];
    const p2 = await parseImport([file("categories.json", JSON.stringify(cats)), file("menuItems.json", JSON.stringify(items))]);
    expect(p2.categories.map((c) => c.name)).toEqual(["Soup"]);
    const built = buildItems(applyMapping(p2.rows, autoMap(p2.headers), p2.firstRow));
    expect(built.items.map((i) => [i.category, i.name, i.price])).toEqual([["Soup", "Manchow", 160]]);
    expect(JSON.stringify(p2)).not.toContain(foreign);
  });

  it("accepts gzip uploads with a size cap and checks real file types", async () => {
    const big = Buffer.alloc(11 * 1024 * 1024, 0x41);
    expect(() => decodeUpload("menu.csv.gz", gzipSync(big))).toThrow(/10 MB/);
    expect(decodeUpload("menu.csv.gz", gzipSync(Buffer.from("a,b\n1,2"))).name).toBe("menu.csv");
    await expect(parseImport([file("menu.xlsx", "Category,Item Name\nA,B")])).rejects.toThrow(/not a real Excel file/);
    await expect(parseImport([file("menu.csv", Buffer.from([0x50, 0x4b, 3, 4, 0, 0]))])).rejects.toThrow(/not a text file/);
    await expect(parseImport([file("menu.exe", "x")])).rejects.toThrow(/only .xlsx/);
    await expect(parseImport([file("menu.json", "{not json")])).rejects.toThrow(/not valid JSON/);
  });
});

describe("zip bomb and macro protection", () => {
  it("rejects macro workbooks and huge expansion ratios", async () => {
    const { default: JSZip } = await import("jszip");
    const mk = async (files: Record<string, string | Buffer>) => {
      const z = new JSZip();
      for (const [n, d] of Object.entries(files)) z.file(n, d);
      return z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    };
    expect(inspectXlsxZip(await mk({ "xl/workbook.xml": "<x/>", "xl/vbaProject.bin": "x" }))).toMatch(/macros/);
    expect(inspectXlsxZip(await mk({ "xl/workbook.xml": "<x/>", "xl/worksheets/sheet1.xml": Buffer.alloc(40 * 1024 * 1024, 0x20) }))).toMatch(/zip bomb/);
    expect(inspectXlsxZip(await mk({ "a.txt": "x" }))).toMatch(/not an Excel workbook/);
    expect(inspectXlsxZip(await mk({ "xl/workbook.xml": "<x/>" }))).toBeNull();
  });
});

describe("export", () => {
  it("guards CSV cells against formula injection", () => {
    const csv = menuCsv([{ ...SAMPLE.items[0], name: "=cmd|' /C calc'!A0", description: "+SUM(1)" } as Record<FieldKey, string | number>]);
    expect(csv).toContain("'=cmd");
    expect(csv).toContain("'+SUM(1)");
  });
});

describe("photo downloads", () => {
  it("refuses private and internal network addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "224.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "142.250.1.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("turns Google Drive and Dropbox share links into direct downloads", () => {
    expect(directPhotoUrl("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view?usp=sharing")).toBe("https://drive.google.com/uc?export=download&id=1AbCdEfGhIjKlMnOp");
    expect(directPhotoUrl("https://www.dropbox.com/s/abc/poha.jpg?dl=0")).toBe("https://www.dropbox.com/s/abc/poha.jpg?dl=1");
    expect(directPhotoUrl("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
  });
  it("never connects to private addresses or plain http", async () => {
    await expect(downloadPhoto("https://127.0.0.1/x.jpg")).rejects.toThrow(/private/);
    await expect(downloadPhoto("https://[::1]/x.jpg")).rejects.toThrow(/private/);
    await expect(downloadPhoto("https://localhost/x.jpg")).rejects.toThrow(/private/);
    await expect(downloadPhoto("http://example.com/x.jpg")).rejects.toThrow(/https/);
    await expect(downloadPhoto("https://example.com:8443/x.jpg")).rejects.toThrow(/standard/);
  });
});
