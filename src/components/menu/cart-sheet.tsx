"use client";

import * as React from "react";
import { MessageCircle } from "lucide-react";
import type { PublicItem } from "@/lib/public-menu";
import type { LangCode } from "@/lib/types";
import { tr, ui, type UiKey } from "@/lib/i18n";
import { formatINR, imgUrl } from "@/lib/format";
import { buildOrderMessage, cartSubtotal, orderLink, validateOrder, type OrderDetails, type OrderingSettings, type ResolvedLine } from "@/lib/ordering";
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
  const [d, setD] = React.useState({ who: tableLabel ?? "", notes: "" });
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  const set = (k: keyof typeof d, v: string) => {
    setD((p) => ({ ...p, [k]: v }));
    setError(null);
  };

  React.useEffect(() => {
    if (preview || tableLabel) return;
    try {
      const g = JSON.parse(localStorage.getItem(GUEST_KEY) || "{}") as { who?: string };
      // Pre-fill what this guest entered last time on this device (client-only storage).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (g.who) setD((p) => ({ ...p, who: p.who || g.who! }));
    } catch {
      /* ignore */
    }
  }, [preview, tableLabel]);

  const byId = new Map(items.map((i) => [i.id, i]));
  const subtotal = cartSubtotal(lines);
  const details: OrderDetails = { who: d.who, notes: d.notes };
  const check = validateOrder(lines, details, settings, openNow);
  const blocking = check.error === "closed" || check.error === "minOrder" || check.error === "empty";

  const send = () => {
    if (!check.ok) {
      const key: Record<string, UiKey> = { who: "errWho", empty: "emptyCart", closed: "closedOrderMsg", minOrder: "minOrderMsg" };
      setError(check.error === "minOrder" ? `${ui(lang, "minOrderMsg")} ${formatINR(settings.minOrderAmount)}` : ui(lang, key[check.error!]));
      return;
    }
    const link = orderLink(settings.whatsappNumber, buildOrderMessage(restaurantName, lines, details));
    if (!preview) {
      localStorage.setItem(GUEST_KEY, JSON.stringify({ who: d.who.trim() }));
      track(slug, "order", { t: tableCode });
    }
    window.open(link, "_blank", "noopener");
    setSent(true);
  };

  const inputCls = "h-12 w-full rounded-xl border px-3 text-base outline-none focus:ring-2";
  const inputStyle = { background: "var(--m-card)", borderColor: "var(--m-border)", color: "var(--m-text)" } as React.CSSProperties;

  return (
    <Sheet
      full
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
            <b className="text-base">{formatINR(subtotal)}</b>
          </button>
          {sent && (
            <button type="button" onClick={() => { onClear(); onClose(); }} className="h-11 w-full cursor-pointer rounded-xl border text-sm font-semibold" style={{ borderColor: "var(--m-border)" }}>
              {ui(lang, "clearOrder")}
            </button>
          )}
        </div>
      }
    >
      <h2 className="pl-14 pt-1 text-[26px] font-bold leading-tight" style={{ fontFamily: "var(--m-heading-font)" }}>{ui(lang, "yourOrder")}</h2>
      <p className="pl-14 text-sm opacity-70">{restaurantName}</p>

      {lines.length === 0 ? (
        <p className="py-10 text-center opacity-70">{ui(lang, "emptyCart")}</p>
      ) : (
        <ul className="mt-5 space-y-2.5">
          {lines.map((l) => {
            const item = byId.get(l.itemId);
            const name = item ? tr(item.name, item.translations, lang) : l.name;
            return (
              <li key={`${l.itemId}|${l.variant ?? ""}`} className="flex items-center gap-3 rounded-[18px] border p-2 pr-3" style={{ borderColor: "var(--m-border)", background: "var(--m-card)" }}>
                {item?.image?.url ? (
                  <img src={imgUrl(item.image.url, 160)} alt="" width={60} height={60} loading="lazy" className="size-[60px] shrink-0 rounded-[14px] object-cover" />
                ) : (
                  <span className="flex size-[60px] shrink-0 items-center justify-center rounded-[14px] text-xl font-bold" style={{ background: "color-mix(in srgb, var(--m-primary) 8%, var(--m-card))", color: "var(--m-primary)", fontFamily: "var(--m-heading-font)" }}>{name.charAt(0)}</span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold" style={{ fontFamily: "var(--m-heading-font)" }}>{name}</div>
                  {(l.variant || l.qty > 1) && <div className="text-xs opacity-60">{l.variant ? `${l.variant} · ` : ""}{formatINR(l.unit)}{l.qty > 1 ? ` × ${l.qty}` : ""}</div>}
                  <b className="text-sm tabular-nums">{formatINR(l.total)}</b>
                </div>
                <QtyControl qty={l.qty} size="icon" lang={lang} itemName={`${name}${l.variant ? ` ${l.variant}` : ""}`} onAdd={() => onQty(l.itemId, l.variant, 1)} onInc={() => onQty(l.itemId, l.variant, l.qty + 1)} onDec={() => onQty(l.itemId, l.variant, l.qty - 1)} />
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-5 space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{ui(lang, "whoLabel")} *</span>
          <input className={inputCls} style={inputStyle} value={d.who} onChange={(e) => set("who", e.target.value)} maxLength={60} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">{ui(lang, "instructions")}</span>
          <textarea className={`${inputCls} h-20 py-2`} style={inputStyle} value={d.notes} onChange={(e) => set("notes", e.target.value)} placeholder={ui(lang, "notesPlaceholder")} maxLength={200} />
        </label>
      </div>

      <dl className="mt-5 space-y-1 text-sm">
        <div className="flex justify-between text-base font-bold"><dt>{ui(lang, "total")}</dt><dd className="tabular-nums">{formatINR(subtotal)}</dd></div>
      </dl>
      {settings.minOrderAmount > 0 && subtotal < settings.minOrderAmount && (
        <p className="mt-3 rounded-lg bg-amber-500/15 px-3 py-2 text-sm">{ui(lang, "minOrderMsg")} {formatINR(settings.minOrderAmount)}</p>
      )}
      {!settings.acceptWhenClosed && !openNow && <p className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">{ui(lang, "closedOrderMsg")}</p>}
      {settings.note && <p className="mt-3 text-sm opacity-80">{settings.note}</p>}
    </Sheet>
  );
}
