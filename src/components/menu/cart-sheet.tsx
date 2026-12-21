"use client";

import * as React from "react";
import { MessageCircle } from "lucide-react";
import type { PublicItem } from "@/lib/public-menu";
import type { LangCode } from "@/lib/types";
import { tr, ui, type UiKey } from "@/lib/i18n";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  buildOrderMessage, cartSubtotal, enabledOrderTypes, orderLink, validateOrder, type OrderDetails, type OrderingSettings, type OrderType, type ResolvedLine,
} from "@/lib/ordering";
import { QtyControl, Sheet, track } from "./menu-parts";

const GUEST_KEY = "skqr-guest";

export function CartSheet({
  restaurantName, slug, settings, lines, items, lang, tableLabel, tableCode, openNow, preview, onQty, onClear, onClose,
}: {
  restaurantName: string;
  slug: string;
  settings: OrderingSettings;
  lines: ResolvedLine[];
  items: PublicItem[];
  lang: LangCode;
  tableLabel: string | null;
  tableCode: string | null;
  openNow: boolean;
  preview: boolean;
  onQty: (itemId: string, variant: string | null, qty: number) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const types = enabledOrderTypes(settings);
  const [type, setType] = React.useState<OrderType>(tableLabel && types.includes("dine_in") ? "dine_in" : types[0]);
  const [d, setD] = React.useState({ name: "", phone: "", table: tableLabel ?? "", address: "", notes: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  const set = (k: keyof typeof d, v: string) => {
    setD((p) => ({ ...p, [k]: v }));
    setError(null);
  };

  React.useEffect(() => {
    if (preview) return;
    try {
      const g = JSON.parse(localStorage.getItem(GUEST_KEY) || "{}") as { name?: string; phone?: string; address?: string };
      // Pre-fill the guest's own details saved on this device (client-only storage).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setD((p) => ({ ...p, name: g.name || p.name, phone: g.phone || p.phone, address: g.address || p.address }));
    } catch {
      /* ignore */
    }
  }, [preview]);

  const byId = new Map(items.map((i) => [i.id, i]));
  const subtotal = cartSubtotal(lines);
  const delivery = type === "delivery" ? settings.deliveryCharge : 0;
  const details: OrderDetails = { type, name: d.name, phone: d.phone, table: d.table, address: d.address, notes: d.notes };
  const check = validateOrder(lines, details, settings, openNow);
  const blocking = check.error === "closed" || check.error === "minOrder" || check.error === "empty";

  const send = () => {
    if (!check.ok) {
      const key: Record<string, UiKey> = { name: "errName", table: "errTable", address: "errAddress", empty: "emptyCart", closed: "closedOrderMsg", minOrder: "minOrderMsg" };
      setError(check.error === "minOrder" ? `${ui(lang, "minOrderMsg")} ${formatINR(settings.minOrderAmount)}` : ui(lang, key[check.error!]));
      return;
    }
    const link = orderLink(settings.whatsappNumber, buildOrderMessage(restaurantName, lines, details, settings));
    if (!preview) {
      localStorage.setItem(GUEST_KEY, JSON.stringify({ name: d.name.trim(), phone: d.phone.trim(), address: d.address.trim() }));
      track(slug, "order", { t: tableCode });
    }
    window.open(link, "_blank", "noopener");
    setSent(true);
  };

  const inputCls = "h-12 w-full rounded-xl border px-3 text-base outline-none focus:ring-2";
  const inputStyle = { background: "var(--m-card)", borderColor: "var(--m-border)", color: "var(--m-text)" } as React.CSSProperties;

  return (
    <Sheet
      onClose={onClose}
      label={ui(lang, "yourOrder")}
      footer={
        <div className="space-y-2">
          {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600">{error}</p>}
          {sent && !error && <p className="rounded-lg bg-green-500/10 px-3 py-2 text-sm text-green-700">{ui(lang, "sentHint")}</p>}
          <button
            type="button"
            onClick={send}
            disabled={blocking}
            className="flex h-14 w-full cursor-pointer items-center justify-between gap-2 rounded-2xl bg-[#25D366] px-4 text-white shadow-lg active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex items-center gap-2 text-base font-bold"><MessageCircle className="size-5" />{ui(lang, "sendWhatsApp")}</span>
            <b className="text-base">{formatINR(subtotal + delivery)}</b>
          </button>
          {sent && (
            <button type="button" onClick={() => { onClear(); onClose(); }} className="h-11 w-full cursor-pointer rounded-xl border text-sm font-semibold" style={{ borderColor: "var(--m-border)" }}>
              {ui(lang, "clearOrder")}
            </button>
          )}
        </div>
      }
    >
      <h2 className="pr-10 text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>{ui(lang, "yourOrder")}</h2>
      <p className="text-sm opacity-70">{restaurantName}</p>

      {lines.length === 0 ? (
        <p className="py-10 text-center opacity-70">{ui(lang, "emptyCart")}</p>
      ) : (
        <ul className="mt-4 divide-y rounded-2xl border" style={{ borderColor: "var(--m-border)", background: "var(--m-card)" }}>
          {lines.map((l) => {
            const item = byId.get(l.itemId);
            const name = item ? tr(item.name, item.translations, lang) : l.name;
            return (
              <li key={`${l.itemId}|${l.variant ?? ""}`} className="flex items-center gap-3 px-3 py-3" style={{ borderColor: "var(--m-border)" }}>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{name}</div>
                  <div className="text-sm opacity-70">{l.variant ? `${l.variant} · ` : ""}{formatINR(l.unit)}</div>
                </div>
                <QtyControl qty={l.qty} lang={lang} itemName={`${name}${l.variant ? ` ${l.variant}` : ""}`} onAdd={() => onQty(l.itemId, l.variant, 1)} onInc={() => onQty(l.itemId, l.variant, l.qty + 1)} onDec={() => onQty(l.itemId, l.variant, l.qty - 1)} />
                <b className="w-16 shrink-0 text-right tabular-nums">{formatINR(l.total)}</b>
              </li>
            );
          })}
        </ul>
      )}

      {types.length > 1 && (
        <fieldset className="mt-5">
          <legend className="mb-2 text-sm font-semibold">{ui(lang, "orderType")}</legend>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${types.length}, minmax(0, 1fr))` }}>
            {types.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={type === t}
                onClick={() => { setType(t); setError(null); }}
                className="h-11 cursor-pointer rounded-xl border text-sm font-semibold"
                style={type === t ? { background: "var(--m-primary)", borderColor: "var(--m-primary)", color: "#fff" } : { borderColor: "var(--m-border)", background: "var(--m-card)" }}
              >
                {ui(lang, t)}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-5 space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{ui(lang, "yourName")} *</span>
          <input className={inputCls} style={inputStyle} value={d.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" maxLength={60} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{ui(lang, "phoneOptional")}</span>
          <input className={inputCls} style={inputStyle} type="tel" inputMode="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" maxLength={20} />
        </label>
        {type === "dine_in" && (
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">{ui(lang, "tableNumber")} *</span>
            <input className={inputCls} style={inputStyle} value={d.table} onChange={(e) => set("table", e.target.value)} maxLength={30} />
          </label>
        )}
        {type === "delivery" && (
          <label className="block">
            <span className="mb-1 block text-sm font-semibold">{ui(lang, "deliveryAddress")} *</span>
            <textarea className={cn(inputCls, "h-24 py-2")} style={inputStyle} value={d.address} onChange={(e) => set("address", e.target.value)} autoComplete="street-address" maxLength={300} />
          </label>
        )}
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{ui(lang, "notesOptional")}</span>
          <input className={inputCls} style={inputStyle} value={d.notes} onChange={(e) => set("notes", e.target.value)} placeholder={ui(lang, "notesPlaceholder")} maxLength={200} />
        </label>
      </div>

      <dl className="mt-5 space-y-1 text-sm">
        <div className="flex justify-between"><dt className="opacity-70">{ui(lang, "subtotal")}</dt><dd className="tabular-nums">{formatINR(subtotal)}</dd></div>
        {delivery > 0 && <div className="flex justify-between"><dt className="opacity-70">{ui(lang, "deliveryCharge")}</dt><dd className="tabular-nums">{formatINR(delivery)}</dd></div>}
        <div className="flex justify-between text-base font-bold"><dt>{ui(lang, "total")}</dt><dd className="tabular-nums">{formatINR(subtotal + delivery)}</dd></div>
      </dl>
      {settings.minOrderAmount > 0 && subtotal < settings.minOrderAmount && (
        <p className="mt-3 rounded-lg bg-amber-500/15 px-3 py-2 text-sm">{ui(lang, "minOrderMsg")} {formatINR(settings.minOrderAmount)}</p>
      )}
      {!settings.acceptWhenClosed && !openNow && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">{ui(lang, "closedOrderMsg")}</p>}
      {settings.note && <p className="mt-3 text-sm opacity-80">{settings.note}</p>}
      <p className="mt-2 text-xs opacity-60">{ui(lang, "payAtRestaurant")}</p>
    </Sheet>
  );
}
