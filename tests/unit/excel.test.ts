import { describe, expect, it } from "vitest";
import { buildWorkbook, parseCsv, readSheet, TEMPLATE_COLUMNS, TEMPLATE_SAMPLE, validateRows } from "@/lib/excel";

describe("CSV parser", () => {
  it("handles quotes, commas, newlines and BOM", () => {
    const rows = parseCsv('\uFEFFa,b,c\r\n"x, y","he said ""hi""",3\n"multi\nline",,\n');
    expect(rows).toEqual([["a", "b", "c"], ["x, y", 'he said "hi"', "3"], ["multi\nline", "", ""]]);
  });
});

describe("import validation", () => {
  it("accepts the template sample and builds half/full variants", async () => {
    const buf = await buildWorkbook(TEMPLATE_SAMPLE);
    const rows = await readSheet(buf, "menu.xlsx");
    expect(rows[0]).toEqual([...TEMPLATE_COLUMNS]);
    const { rows: parsed, headerError } = validateRows(rows);
    expect(headerError).toBeNull();
    expect(parsed).toHaveLength(3);
    expect(parsed.every((r) => r.errors.length === 0)).toBe(true);
    const butter = parsed[1].data!;
    expect(butter.foodType).toBe("nonveg");
    expect(butter.halfPrice).toBe(220);
    expect(butter.fullPrice).toBe(380);
    expect(butter.price).toBe(220);
    expect(parsed[0].data!.hindiName).toBe("पनीर टिक्का");
  });

  it("reports negative prices, bad food types and missing fields", () => {
    const { rows } = validateRows([
      ["Category", "Item Name", "Price", "Food Type", "Available"],
      ["Starters", "Bad", "-10", "Veg", "Yes"],
      ["", "No category", "10", "Veg", "Yes"],
      ["Starters", "Weird", "10", "Fish", "maybe"],
      ["Starters", "NaN", "abc", "Veg", "Yes"],
    ]);
    expect(rows[0].errors).toContain("Price cannot be negative");
    expect(rows[1].errors).toContain("Category is required");
    expect(rows[2].errors.join()).toMatch(/Food Type/);
    expect(rows[2].errors.join()).toMatch(/Available/);
    expect(rows[3].errors).toContain("Price must be a number");
  });

  it("rejects files without required headers", () => {
    expect(validateRows([["Foo", "Bar"]]).headerError).toMatch(/Missing required/);
  });

  it("parses ₹ and comma formatted prices", () => {
    const { rows } = validateRows([["Category", "Item Name", "Price"], ["A", "B", "₹1,250.50"]]);
    expect(rows[0].data!.price).toBe(1250.5);
  });
});
