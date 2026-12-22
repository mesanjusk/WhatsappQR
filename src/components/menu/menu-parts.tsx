"use client";

import * as React from "react";
import { ArrowLeft, Minus, Plus, X } from "lucide-react";
import type { LangCode } from "@/lib/types";
import { ui } from "@/lib/i18n";
import { MAX_QTY } from "@/lib/ordering";
import { cn } from "@/lib/utils";

export function track(slug: string, type: "visit" | "category" | "item" | "order", extra: Record<string, string | null | undefined> = {}) {
  try {
    const payload = JSON.stringify({ slug, type, ...extra });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track", new Blob([payload], { type: "application/json" }));
    else fetch("/api/track", { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true });
  } catch {
    /* analytics must never break the menu */
  }
}

export function QtyControl({ qty, onAdd, onInc, onDec, lang, hasOptions, size = "md", itemName }: { qty: number; onAdd: () => void; onInc: () => void; onDec: () => void; lang: LangCode; hasOptions?: boolean; size?: "md" | "lg" | "icon"; itemName?: string }) {
  const h = size === "lg" ? "h-11" : "h-9";
  if (size === "icon") {
    // Compact control for photo cards: a round "+" that becomes − n + once added.
    if (qty < 1) {
      return (
        <button
          type="button"
          onClick={onAdd}
          aria-label={itemName ? `${ui(lang, "add")} ${itemName}` : ui(lang, "add")}
          className="flex size-[34px] cursor-pointer items-center justify-center rounded-full text-white shadow-[0_4px_10px_rgba(26,34,53,0.3)] active:scale-90"
          style={{ background: "var(--m-primary)" }}
        >
          <Plus className="size-5" strokeWidth={2.5} />
        </button>
      );
    }
    return (
      <div className="inline-flex h-[34px] items-center rounded-full font-bold shadow-md" style={{ background: "var(--m-accent, var(--m-primary))", color: "var(--m-on-accent, #fff)" }}>
        <button type="button" onClick={onDec} aria-label={itemName ? `Remove one ${itemName}` : "Decrease quantity"} className="flex size-9 cursor-pointer items-center justify-center active:scale-90"><Minus className="size-4" /></button>
        <span className="min-w-4 text-center text-sm font-bold tabular-nums" aria-live="polite">{qty}</span>
        <button type="button" onClick={onInc} disabled={qty >= MAX_QTY} aria-label={itemName ? `Add one ${itemName}` : "Increase quantity"} className="flex size-9 cursor-pointer items-center justify-center active:scale-90 disabled:opacity-50"><Plus className="size-4" /></button>
      </div>
    );
  }
  if (qty < 1) {
    return (
      <button
        type="button"
        onClick={onAdd}
        aria-label={itemName ? `${ui(lang, "add")} ${itemName}` : undefined}
        className={cn("inline-flex min-w-[88px] cursor-pointer flex-col items-center justify-center rounded-xl border-2 bg-[var(--m-card)] px-3 text-sm font-bold uppercase tracking-wide shadow-sm active:scale-95", h)}
        style={{ borderColor: "var(--m-primary)", color: "var(--m-primary)" }}
      >
        <span className="inline-flex items-center gap-1"><Plus className="size-4" />{ui(lang, "add")}</span>
        {hasOptions && <span className="-mt-0.5 text-[9px] font-medium normal-case opacity-70">{ui(lang, "options")}</span>}
      </button>
    );
  }
  return (
    <div className={cn("inline-flex min-w-[88px] items-center justify-between rounded-xl text-white shadow-sm", h)} style={{ background: "var(--m-primary)" }}>
      <button type="button" onClick={onDec} aria-label={itemName ? `Remove one ${itemName}` : "Decrease quantity"} className={cn("flex cursor-pointer items-center justify-center active:scale-90", h, size === "lg" ? "w-11" : "w-9")}><Minus className="size-4" /></button>
      <span className="min-w-5 text-center text-sm font-bold tabular-nums" aria-live="polite">{qty}</span>
      <button type="button" onClick={onInc} disabled={qty >= MAX_QTY} aria-label={itemName ? `Add one ${itemName}` : "Increase quantity"} className={cn("flex cursor-pointer items-center justify-center active:scale-90 disabled:opacity-50", h, size === "lg" ? "w-11" : "w-9")}><Plus className="size-4" /></button>
    </div>
  );
}

export function Sheet({ children, onClose, label, footer, full, dark }: {
  children: React.ReactNode; onClose: () => void; label: string; footer?: React.ReactNode;
  /** Full-screen page (dish details, order) with a back arrow; the phone's Back button closes it too. */
  full?: boolean;
  /** Navy page background (premium dish details). */
  dark?: boolean;
}) {
  const close = React.useRef(onClose);
  React.useEffect(() => {
    close.current = onClose;
  });
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  React.useEffect(() => {
    if (!full) return;
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let popped = false;
    window.history.pushState({ skqrSheet: true }, "");
    const onPop = () => {
      popped = true;
      close.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      document.body.style.overflow = body;
      window.removeEventListener("popstate", onPop);
      if (!popped && window.history.state?.skqrSheet) window.history.back();
    };
  }, [full]);

  if (full) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col" role="dialog" aria-modal="true" aria-label={label} style={{ background: dark ? "#1A2235" : "var(--m-bg)", color: dark ? "#fff" : "var(--m-text)" }}>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute left-4 top-[max(1rem,env(safe-area-inset-top))] z-10 flex size-10 cursor-pointer items-center justify-center rounded-full border shadow-md backdrop-blur"
          style={dark ? { background: "rgba(26,34,53,.35)", borderColor: "rgba(255,255,255,.4)", color: "#fff" } : { background: "var(--m-card)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
        >
          <ArrowLeft className="size-5" />
        </button>
        <div className="mx-auto w-full max-w-lg flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        {footer && (
          <div className="border-t" style={{ borderColor: dark ? "rgba(255,255,255,.12)" : "var(--m-border)", background: dark ? "#1A2235" : "var(--m-bg)" }}>
            <div className="mx-auto w-full max-w-lg p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl shadow-2xl sm:rounded-3xl" style={{ background: "var(--m-bg)", color: "var(--m-text)" }}>
        <div aria-hidden className="absolute left-1/2 top-2 z-10 h-1.5 w-10 -translate-x-1/2 rounded-full bg-black/20 sm:hidden" />
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 flex size-10 cursor-pointer items-center justify-center rounded-full bg-black/40 text-white">
          <X className="size-5" />
        </button>
        <div className="overflow-y-auto overscroll-contain p-5">{children}</div>
        {footer && <div className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" style={{ borderColor: "var(--m-border)" }}>{footer}</div>}
      </div>
    </div>
  );
}
