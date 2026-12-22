/**
 * WhatsApp ordering: the guest builds an order on the public menu and sends it to the
 * restaurant's WhatsApp as a pre-filled message. No payment and no order is stored on
 * the server – the restaurant confirms the order on WhatsApp.
 * Shared by the server (validation, defaults) and the browser (cart, message).
 */
import type { PriceVariant } from "./types";

export const ORDER_TYPES = ["dine_in", "takeaway", "delivery"] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export interface OrderingSettings {
  /** Master switch, controlled by the restaurant owner. */
  whatsappEnabled: boolean;
  dineIn: boolean;
  takeaway: boolean;
  delivery: boolean;
  /** Number that receives orders. Empty → the restaurant's WhatsApp number. */
  whatsappNumber: string;
  /** Minimum order value in ₹ (0 = none). */
  minOrderAmount: number;
  /** Delivery charge in ₹ added to delivery orders (0 = free / not stated). */
  deliveryCharge: number;
  /** Short note shown in the cart, e.g. "Delivery within 3 km". */
  note: string;
  /** Let guests send orders while the restaurant is closed (by opening hours). */
  acceptWhenClosed: boolean;
}

export const DEFAULT_ORDERING: OrderingSettings = {
  whatsappEnabled: false,
  dineIn: true,
  takeaway: true,
  delivery: false,
  whatsappNumber: "",
  minOrderAmount: 0,
  deliveryCharge: 0,
  note: "",
  acceptWhenClosed: false,
};

export function orderingOrDefault(o: Partial<OrderingSettings> | null | undefined): OrderingSettings {
  return { ...DEFAULT_ORDERING, ...(o ?? {}) };
}

export function enabledOrderTypes(o: OrderingSettings): OrderType[] {
  return ORDER_TYPES.filter((t) => (t === "dine_in" ? o.dineIn : t === "takeaway" ? o.takeaway : o.delivery));
}

/** Digits for wa.me. 10-digit Indian numbers get the 91 country code. */
export function waDigits(phone: string): string {
  const d = (phone || "").replace(/\D/g, "").replace(/^0+/, "");
  return d.length === 10 ? `91${d}` : d;
}

export interface OrderableItem {
  id: string;
  name: string;
  price: number;
  discountPrice: number | null;
  variants: PriceVariant[];
  isAvailable: boolean;
}

export interface CartLine {
  itemId: string;
  /** Variant name, or null for items without variants. */
  variant: string | null;
  qty: number;
}

export const MAX_QTY = 50;
export const lineKey = (itemId: string, variant: string | null) => `${itemId}|${variant ?? ""}`;

/** Effective unit price (offer price when set). Null when the item/variant no longer exists. */
export function unitPrice(item: OrderableItem, variant: string | null): number | null {
  if (item.variants.length) {
    const v = item.variants.find((x) => x.name === variant);
    if (!v) return null;
    return v.discountPrice ?? v.price;
  }
  if (variant) return null;
  return item.discountPrice ?? item.price;
}

export interface ResolvedLine extends CartLine {
  name: string;
  unit: number;
  total: number;
}

/** Drops lines whose item is gone, sold out, or changed; clamps quantities. */
export function resolveCart(lines: CartLine[], items: OrderableItem[]): ResolvedLine[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: ResolvedLine[] = [];
  for (const l of lines) {
    const item = byId.get(l.itemId);
    if (!item || !item.isAvailable) continue;
    const unit = unitPrice(item, l.variant);
    const qty = Math.min(MAX_QTY, Math.max(0, Math.floor(l.qty)));
    if (unit == null || qty < 1) continue;
    out.push({ ...l, qty, name: item.name, unit, total: unit * qty });
  }
  return out;
}

export const cartCount = (lines: ResolvedLine[]) => lines.reduce((s, l) => s + l.qty, 0);
export const cartSubtotal = (lines: ResolvedLine[]) => lines.reduce((s, l) => s + l.total, 0);

function money(n: number) {
  return `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/** What the guest fills in: who/where the order is for (room no., table no. or name) and optional instructions. */
export interface OrderDetails {
  who: string;
  notes?: string;
}

/** Plain-text order for WhatsApp (item names in the restaurant's base language). */
export function buildOrderMessage(restaurantName: string, lines: ResolvedLine[], d: OrderDetails): string {
  const out = [`*New order – ${restaurantName}*`, `Room / Table / Name: ${d.who.trim()}`, "", "*Items*"];
  lines.forEach((l, i) => out.push(`${i + 1}. ${l.name}${l.variant ? ` (${l.variant})` : ""} × ${l.qty} = ${money(l.total)}`));
  out.push("", `*Total: ${money(cartSubtotal(lines))}*`);
  if (d.notes?.trim()) out.push("", `Instructions: ${d.notes.trim()}`);
  out.push("", "Sent from the SK QR Menu. Please confirm my order.");
  return out.join("\n");
}

export function orderLink(number: string, message: string): string {
  return `https://wa.me/${waDigits(number)}?text=${encodeURIComponent(message)}`;
}

export interface OrderValidation {
  ok: boolean;
  error?: "empty" | "who" | "minOrder" | "closed";
}

export function validateOrder(lines: ResolvedLine[], d: OrderDetails, s: OrderingSettings, openNow: boolean): OrderValidation {
  if (!lines.length) return { ok: false, error: "empty" };
  if (!s.acceptWhenClosed && !openNow) return { ok: false, error: "closed" };
  if (s.minOrderAmount > 0 && cartSubtotal(lines) < s.minOrderAmount) return { ok: false, error: "minOrder" };
  if (!d.who.trim()) return { ok: false, error: "who" };
  return { ok: true };
}
