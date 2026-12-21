import { describe, expect, it } from "vitest";
import { buildOrderMessage, DEFAULT_ORDERING, enabledOrderTypes, orderLink, resolveCart, validateOrder, waDigits, type OrderableItem } from "@/lib/ordering";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { loginSchema, orderingSchema, staffSchema } from "@/lib/validators";

const items: OrderableItem[] = [
  { id: "a", name: "Paneer Tikka", price: 260, discountPrice: 240, variants: [], isAvailable: true },
  { id: "b", name: "Dal Tadka", price: 0, discountPrice: null, variants: [{ name: "Half", price: 100, discountPrice: null }, { name: "Full", price: 160, discountPrice: 150 }], isAvailable: true },
  { id: "c", name: "Sold Out Dish", price: 99, discountPrice: null, variants: [], isAvailable: false },
];

describe("phone numbers (WhatsApp login)", () => {
  it("normalizes Indian numbers in any common format", () => {
    for (const v of ["9876543210", "+91 98765 43210", "098765-43210", "91 9876543210", "+919876543210", "0091 98765 43210"]) expect(normalizePhone(v), v).toBe("919876543210");
  });
  it("rejects invalid input", () => {
    for (const v of ["", "12345", "1234567890", "abc", "owner@x.com", "+91 12345 67890"]) expect(normalizePhone(v), v).toBeNull();
  });
  it("keeps other country codes", () => {
    expect(normalizePhone("+44 7911 123456")).toBe("447911123456");
  });
  it("formats for display", () => {
    expect(formatPhone("919876543210")).toBe("+91 98765 43210");
  });
  it("login accepts a phone or an email", () => {
    expect(loginSchema.parse({ login: "98765 43210", password: "x" }).login).toBe("98765 43210");
    expect(loginSchema.parse({ email: "Admin@X.com", password: "x" }).login).toBe("admin@x.com");
    expect(() => loginSchema.parse({ password: "x" })).toThrow();
  });
  it("staff are invited by WhatsApp number; email optional", () => {
    expect(staffSchema.parse({ name: "Waiter", phone: "98765 43210" })).toMatchObject({ phone: "919876543210", email: "" });
    expect(() => staffSchema.parse({ name: "Waiter", phone: "123" })).toThrow();
  });
});

describe("WhatsApp ordering", () => {
  it("resolves cart lines with offer prices and drops invalid lines", () => {
    const lines = resolveCart(
      [
        { itemId: "a", variant: null, qty: 2 },
        { itemId: "b", variant: "Full", qty: 1 },
        { itemId: "b", variant: "Quarter", qty: 1 }, // variant no longer exists
        { itemId: "c", variant: null, qty: 1 }, // sold out
        { itemId: "zzz", variant: null, qty: 1 }, // deleted
        { itemId: "a", variant: "Half", qty: 1 }, // no variants on this item
        { itemId: "b", variant: "Half", qty: 500 }, // clamped
      ],
      items,
    );
    expect(lines.map((l) => [l.name, l.variant, l.qty, l.unit, l.total])).toEqual([
      ["Paneer Tikka", null, 2, 240, 480],
      ["Dal Tadka", "Full", 1, 150, 150],
      ["Dal Tadka", "Half", 50, 100, 5000],
    ]);
  });

  it("builds a readable WhatsApp message and link", () => {
    const lines = resolveCart([{ itemId: "a", variant: null, qty: 2 }, { itemId: "b", variant: "Half", qty: 1 }], items);
    const msg = buildOrderMessage("Cafe Mahi", lines, { type: "delivery", name: "Ravi", phone: "98765 43210", address: "12 MG Road, Pune", notes: "Less spicy" }, { deliveryCharge: 30 });
    expect(msg).toContain("*New order – Cafe Mahi*");
    expect(msg).toContain("Type: Delivery");
    expect(msg).toContain("1. Paneer Tikka × 2 = ₹480");
    expect(msg).toContain("2. Dal Tadka (Half) × 1 = ₹100");
    expect(msg).toContain("Delivery: ₹30");
    expect(msg).toContain("*Total: ₹610*");
    expect(msg).toContain("Address: 12 MG Road, Pune");
    const link = orderLink("+91 98765 43210", msg);
    expect(link.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe(msg);
  });

  it("validates orders", () => {
    const s = { ...DEFAULT_ORDERING, whatsappEnabled: true, delivery: true, minOrderAmount: 200 };
    const lines = resolveCart([{ itemId: "a", variant: null, qty: 1 }], items);
    const d = { type: "dine_in" as const, name: "Ravi", table: "T1" };
    expect(validateOrder([], d, s, true).error).toBe("empty");
    expect(validateOrder(lines, d, s, true)).toEqual({ ok: true });
    expect(validateOrder(lines, d, s, false).error).toBe("closed");
    expect(validateOrder(lines, d, { ...s, acceptWhenClosed: true }, false).ok).toBe(true);
    expect(validateOrder(lines, d, { ...s, minOrderAmount: 500 }, true).error).toBe("minOrder");
    expect(validateOrder(lines, { ...d, name: " " }, s, true).error).toBe("name");
    expect(validateOrder(lines, { ...d, table: "" }, s, true).error).toBe("table");
    expect(validateOrder(lines, { type: "delivery", name: "Ravi", address: "x" }, s, true).error).toBe("address");
  });

  it("settings: enabled order types, number formatting and validation", () => {
    expect(enabledOrderTypes({ ...DEFAULT_ORDERING, delivery: true })).toEqual(["dine_in", "takeaway", "delivery"]);
    expect(waDigits("098765 43210")).toBe("919876543210");
    expect(() => orderingSchema.parse({ ...DEFAULT_ORDERING, whatsappEnabled: true, dineIn: false, takeaway: false, delivery: false })).toThrow();
    expect(() => orderingSchema.parse({ ...DEFAULT_ORDERING, minOrderAmount: -1 })).toThrow();
  });
});
