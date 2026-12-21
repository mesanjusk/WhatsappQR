import { describe, expect, it } from "vitest";
import { computeSubscriptionState } from "@/lib/subscription-status";
import { isValidSlug, slugify } from "@/lib/slug";
import { menuItemSchema } from "@/lib/validators";
import { isOpenNow } from "@/lib/format";
import { tr } from "@/lib/i18n";

const day = 864e5;
const now = new Date("2026-06-15T12:00:00Z");
const sub = (expiresInDays: number, extra: Partial<{ isTrial: boolean; isSuspended: boolean; graceDays: number }> = {}) => ({
  isTrial: false, isSuspended: false, graceDays: 3, startDate: new Date(now.getTime() - 30 * day), expiryDate: new Date(now.getTime() + expiresInDays * day), ...extra,
});

describe("subscription status", () => {
  it("active, expiring soon, trial, grace, expired, suspended", () => {
    expect(computeSubscriptionState(sub(30), 7, now).status).toBe("active");
    expect(computeSubscriptionState(sub(5), 7, now).status).toBe("expiring_soon");
    expect(computeSubscriptionState(sub(10, { isTrial: true }), 7, now).status).toBe("trial");
    const grace = computeSubscriptionState(sub(-2), 7, now);
    expect(grace).toMatchObject({ status: "expiring_soon", inGrace: true, blocked: false });
    expect(computeSubscriptionState(sub(-5), 7, now)).toMatchObject({ status: "expired", blocked: true });
    expect(computeSubscriptionState(sub(30, { isSuspended: true }), 7, now)).toMatchObject({ status: "suspended", blocked: true });
    expect(computeSubscriptionState(null, 7, now).status).toBe("none");
  });
});

describe("slugs", () => {
  it("slugifies and protects reserved words", () => {
    expect(slugify("Vanasthali  Family & Café!")).toBe("vanasthali-family-and-cafe");
    expect(isValidSlug("vanasthali")).toBe(true);
    for (const r of ["admin", "dashboard", "login", "api", "setup"]) expect(isValidSlug(r)).toBe(false);
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("Bad Slug")).toBe(false);
  });
});

describe("menu item validation", () => {
  const base = { name: "Dal Tadka", categoryId: "a".repeat(24), price: 180 };
  it("rejects negative prices", () => {
    expect(menuItemSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
    expect(menuItemSchema.safeParse({ ...base, variants: [{ name: "Half", price: -5 }] }).success).toBe(false);
  });
  it("accepts unlimited custom variants and rejects duplicate names", () => {
    const ok = menuItemSchema.parse({ ...base, variants: [{ name: "Half", price: 120 }, { name: "Full", price: 200 }, { name: "Family pack", price: 380 }] });
    expect(ok.variants).toHaveLength(3);
    expect(menuItemSchema.safeParse({ ...base, variants: [{ name: "Half", price: 1 }, { name: "half", price: 2 }] }).success).toBe(false);
  });
  it("requires discount below base price", () => {
    expect(menuItemSchema.safeParse({ ...base, discountPrice: 200 }).success).toBe(false);
    expect(menuItemSchema.parse({ ...base, discountPrice: 150 }).discountPrice).toBe(150);
  });
});

describe("helpers", () => {
  it("opening hours handle overnight ranges (IST)", () => {
    // 2026-06-15T18:00Z = 23:30 IST Monday
    const t = new Date("2026-06-15T18:00:00Z");
    expect(isOpenNow({ open: "11:00", close: "23:00", closedDays: [] }, t)).toBe(false);
    expect(isOpenNow({ open: "18:00", close: "02:00", closedDays: [] }, t)).toBe(true);
    expect(isOpenNow({ open: "18:00", close: "02:00", closedDays: [1] }, t)).toBe(false);
  });
  it("translation falls back to English", () => {
    expect(tr("Tea", { hi: { name: "चाय" } }, "hi")).toBe("चाय");
    expect(tr("Tea", { hi: { name: "चाय" } }, "mr")).toBe("Tea");
    expect(tr("Tea", { hi: { name: "  " } }, "hi")).toBe("Tea");
  });
});
