"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, Clock, Flame, Info, Languages, Leaf, MapPin, MessageCircle, MoreVertical, Phone, Search, Sparkles, Star, ChevronDown, ChefHat, ShoppingBag, ChevronRight } from "lucide-react";
import type { PublicItem, PublicMenu } from "@/lib/public-menu";
import type { FoodType, LangCode, MenuLayout } from "@/lib/types";
import { LANGS, tr, ui } from "@/lib/i18n";
import { formatINR, imgUrl, isOpenNow, to12h } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FoodMark } from "./food-mark";
import { lineKey, MAX_QTY, resolveCart, cartCount, cartSubtotal, type CartLine } from "@/lib/ordering";
import { CartSheet } from "./cart-sheet";
import { QtyControl, Sheet, track } from "./menu-parts";
import { menuFontVars } from "./menu-fonts";

const FONT_VAR: Record<string, string> = { modern: "var(--mf-modern)", elegant: "var(--mf-elegant)", friendly: "var(--mf-friendly)", classic: "var(--mf-classic)" };

function mix(hex: string, other: string, amount: number) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ch = (n: number, s: number) => (n >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) * (1 - amount) + ch(b, s) * amount);
  return `#${[m(16), m(8), m(0)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function Price({ item, layout }: { item: Pick<PublicItem, "price" | "discountPrice" | "variants">; layout: MenuLayout }) {
  if (item.variants.length) {
    return (
      <div className={cn("flex flex-wrap gap-x-3 gap-y-1 text-sm", layout === "classic" && "justify-end")}>
        {item.variants.map((v) => (
          <span key={v.name} className="whitespace-nowrap">
            <span className="opacity-70">{v.name}</span>{" "}
            {v.discountPrice != null ? (
              <>
                <s className="opacity-50">{formatINR(v.price)}</s> <b style={{ color: "var(--m-primary)" }}>{formatINR(v.discountPrice)}</b>
              </>
            ) : (
              <b>{formatINR(v.price)}</b>
            )}
          </span>
        ))}
      </div>
    );
  }
  return item.discountPrice != null ? (
    <span className="whitespace-nowrap font-semibold">
      <s className="mr-1 font-normal opacity-50">{formatINR(item.price)}</s>
      <span style={{ color: "var(--m-primary)" }}>{formatINR(item.discountPrice)}</span>
    </span>
  ) : (
    <span className="whitespace-nowrap font-semibold">{formatINR(item.price)}</span>
  );
}

function Tags({ item, lang }: { item: PublicItem; lang: LangCode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!item.isAvailable && <span className="rounded bg-zinc-500/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide opacity-80">{ui(lang, "soldOut")}</span>}
      {item.isBestseller && (
        <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: "var(--m-secondary)", color: "var(--m-on-secondary)" }}>
          <Star className="size-3" /> {ui(lang, "bestseller")}
        </span>
      )}
      {item.isChefSpecial && (
        <span className="inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[11px] font-semibold" style={{ borderColor: "var(--m-primary)", color: "var(--m-primary)" }}>
          <ChefHat className="size-3" /> {ui(lang, "chefSpecial")}
        </span>
      )}
      {item.spicyLevel > 0 && (
        <span className="inline-flex text-red-600" title={ui(lang, "spicy")} aria-label={`${ui(lang, "spicy")} ${item.spicyLevel}/3`}>
          {Array.from({ length: item.spicyLevel }).map((_, i) => <Flame key={i} className="size-3.5" />)}
        </span>
      )}
    </div>
  );
}

/** Quantity of an item in the cart, and how to change it (null when ordering is off). */
export type OrderControl = { qty: number; onAdd: () => void; onInc: () => void; onDec: () => void; hasOptions: boolean } | null;

function ItemRow({ item, lang, layout, showImages, showDescriptions, onOpen, order }: {
  item: PublicItem; lang: LangCode; layout: MenuLayout; showImages: boolean; showDescriptions: boolean; onOpen: (i: PublicItem) => void; order: OrderControl;
}) {
  const name = tr(item.name, item.translations, lang);
  const control = order && item.isAvailable ? <QtyControl {...order} lang={lang} itemName={name} /> : null;
  const desc = tr(item.description, item.translations, lang, "description");
  const img = showImages && item.image?.url;
  const dim = !item.isAvailable ? "opacity-55" : "";

  if (layout === "classic" || layout === "minimal") {
    return (
      <div className={cn("flex items-center gap-3", layout === "minimal" && "border-b border-[var(--m-border)]")}>
      <button type="button" onClick={() => onOpen(item)} className={cn("block min-w-0 flex-1 cursor-pointer py-3 text-left", dim, layout === "minimal" && "py-2.5")}>
        <div className="flex items-baseline gap-2">
          <FoodMark type={item.foodType} size={13} />
          <span className="font-semibold">{name}</span>
          {layout === "classic" && !item.variants.length && <span className="mx-1 min-w-4 flex-1 translate-y-[-3px] border-b-2 border-dotted border-[var(--m-border)]" aria-hidden />}
          {layout === "minimal" && <span className="flex-1" />}
          {!item.variants.length && <Price item={item} layout={layout} />}
        </div>
        {item.variants.length > 0 && <div className="mt-1 pl-5"><Price item={item} layout="minimal" /></div>}
        {showDescriptions && desc && <p className="mt-0.5 pl-5 text-sm opacity-70">{desc}</p>}
        <div className="mt-1 pl-5"><Tags item={item} lang={lang} /></div>
      </button>
      {control && <div className="shrink-0">{control}</div>}
      </div>
    );
  }

  // cards, dark, traditional: food-app grid card – photo on top with ADD over its edge, details below.
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-sm" style={{ background: "var(--m-card)", borderColor: "var(--m-border)" }} data-testid="dish">
      {showImages && (
        <div className="relative">
          <button type="button" tabIndex={-1} aria-hidden onClick={() => onOpen(item)} className={cn("block aspect-square w-full cursor-pointer overflow-hidden", dim)} style={{ background: "color-mix(in srgb, var(--m-primary) 10%, var(--m-card))" }}>
            {img ? (
              <img src={imgUrl(item.image!.url, 320)} alt="" width={200} height={200} loading="lazy" decoding="async" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-4xl font-extrabold opacity-30" style={{ color: "var(--m-primary)", fontFamily: "var(--m-heading-font)" }}>{name.charAt(0)}</span>
            )}
          </button>
          {control && <div className="absolute inset-x-0 -bottom-4 z-[1] flex justify-center">{control}</div>}
        </div>
      )}
      <button type="button" onClick={() => onOpen(item)} className={cn("flex min-w-0 flex-1 cursor-pointer flex-col p-2.5 text-left transition active:opacity-80", showImages && control && "pt-6", dim)}>
        <div className="flex flex-wrap items-center gap-1">
          <FoodMark type={item.foodType} size={13} />
          <Tags item={item} lang={lang} />
        </div>
        <h3 className="mt-1 line-clamp-2 text-sm font-bold leading-snug sm:text-[15px]" style={{ fontFamily: "var(--m-heading-font)" }}>{name}</h3>
        <div className="mt-0.5 text-sm"><Price item={item} layout={layout} /></div>
        {showDescriptions && desc && <p className="mt-1 line-clamp-2 text-xs leading-snug opacity-65">{desc}</p>}
      </button>
      {!showImages && control && <div className="flex justify-center px-2.5 pb-2.5">{control}</div>}
    </div>
  );
}

export function MenuView({ menu, tableLabel, tableCode, source, preview = false, previewWidth }: {
  menu: PublicMenu;
  tableLabel?: string | null;
  tableCode?: string | null;
  source?: string | null;
  preview?: boolean;
  previewWidth?: "mobile" | "desktop";
}) {
  const { restaurant: r, theme } = menu;
  const languages = r.languages.length ? r.languages : (["en"] as LangCode[]);
  const [lang, setLang] = React.useState<LangCode>(r.defaultLanguage);
  const [q, setQ] = React.useState("");
  const [diet, setDiet] = React.useState<FoodType | "all">("all");
  const [activeCat, setActiveCat] = React.useState<string | null>(menu.categories[0]?.id ?? null);
  const [openItem, setOpenItem] = React.useState<PublicItem | null>(null);
  const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>({});
  const [showInfo, setShowInfo] = React.useState(false);
  const [closedCats, setClosedCats] = React.useState<Record<string, boolean>>({});
  const [onlyBest, setOnlyBest] = React.useState(false);
  const [showNav, setShowNav] = React.useState(false);
  const [showMore, setShowMore] = React.useState(false);
  // Category pictures shrink to names once the guest scrolls into the dishes (like food apps).
  const [compact, setCompact] = React.useState(false);
  React.useEffect(() => {
    if (preview) return;
    const onScroll = () => setCompact((c) => (c ? window.scrollY > 40 : window.scrollY > 160));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [preview]);
  const navRef = React.useRef<HTMLDivElement>(null);
  const ordering = r.ordering;
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [showCart, setShowCart] = React.useState(false);
  const cartKey = `skqr-cart-${r.slug}`;
  React.useEffect(() => {
    if (!ordering || preview) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(cartKey) || "[]") as CartLine[];
      // Restore this tab's cart after a reload (client-only storage).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved) && saved.length) setCart(saved);
    } catch {
      /* ignore a corrupt cart */
    }
  }, [cartKey, ordering, preview]);
  const updateCart = (fn: (prev: CartLine[]) => CartLine[]) =>
    setCart((prev) => {
      const next = fn(prev).filter((l) => l.qty > 0);
      if (!preview) sessionStorage.setItem(cartKey, JSON.stringify(next));
      return next;
    });
  const qtyOf = (itemId: string, variant: string | null) => cart.find((l) => lineKey(l.itemId, l.variant) === lineKey(itemId, variant))?.qty ?? 0;
  const setQty = (itemId: string, variant: string | null, qty: number) =>
    updateCart((prev) => {
      const k = lineKey(itemId, variant);
      const q = Math.max(0, Math.min(MAX_QTY, qty));
      return prev.some((l) => lineKey(l.itemId, l.variant) === k) ? prev.map((l) => (lineKey(l.itemId, l.variant) === k ? { ...l, qty: q } : l)) : [...prev, { itemId, variant, qty: q }];
    });
  const resolved = ordering ? resolveCart(cart, menu.items) : [];
  const count = cartCount(resolved);
  const subtotal = cartSubtotal(resolved);

  React.useEffect(() => {
    if (preview) return;
    const saved = localStorage.getItem(`skqr-lang-${r.slug}`) as LangCode | null;
    // Restore the guest's language choice (client-only storage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved && languages.includes(saved)) setLang(saved);
    track(r.slug, "visit", { t: tableCode, s: source });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openNow = isOpenNow(r.hours);
  React.useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const layout = theme.layout;
  const dark = theme.mode === "dark" || layout === "dark";
  const bg = theme.backgroundColor;
  const text = theme.textColor;
  const vars = {
    "--m-primary": theme.primaryColor,
    "--m-secondary": theme.secondaryColor,
    "--m-on-secondary": mix(theme.secondaryColor, "#000000", 0.7),
    "--m-bg": bg,
    "--m-text": text,
    "--m-card": dark ? mix(bg, "#ffffff", 0.06) : "#ffffff",
    "--m-border": dark ? mix(bg, "#ffffff", 0.14) : mix(bg, "#000000", 0.1),
    "--m-heading-font": FONT_VAR[theme.fontStyle] ?? FONT_VAR.modern,
    fontFamily: `${FONT_VAR[theme.fontStyle] ?? FONT_VAR.modern}, var(--font-deva), system-ui, sans-serif`,
    background: bg,
    color: text,
  } as React.CSSProperties;

  const needle = q.trim().toLowerCase();
  const matches = React.useCallback(
    (i: PublicItem) => {
      if (diet !== "all" && i.foodType !== diet) return false;
      if (onlyBest && !i.isBestseller) return false;
      if (!needle) return true;
      return [i.name, i.description, i.translations?.hi?.name, i.translations?.mr?.name].some((s) => s?.toLowerCase().includes(needle));
    },
    [diet, needle, onlyBest],
  );
  const filtered = menu.items.filter(matches);
  const specials = filtered.filter((i) => i.isTodaySpecial);
  const diets = (["veg", "nonveg", "egg"] as FoodType[]).filter((d) => menu.items.some((i) => i.foodType === d));
  const visibleCats = menu.categories.filter((c) => filtered.some((i) => i.categoryId === c.id));
  const allVeg = menu.items.length > 0 && menu.items.every((i) => i.foodType === "veg");
  const hasBest = menu.items.some((i) => i.isBestseller);
  const photoLayout = layout !== "classic" && layout !== "minimal";
  // Round category pictures: the category's own image, otherwise its first dish photo.
  const catPhoto = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const c of menu.categories) {
      const u = c.image?.url ?? menu.items.find((i) => i.categoryId === c.id && i.image?.url)?.image?.url;
      if (u) m.set(c.id, u);
    }
    return m;
  }, [menu]);

  // Scroll spy for the sticky category bar.
  React.useEffect(() => {
    if (preview) return;
    const els = visibleCats.map((c) => document.getElementById(`cat-${c.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActiveCat(vis.target.id.replace("cat-", ""));
      },
      { rootMargin: "-120px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [visibleCats.map((c) => c.id).join(","), preview]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const btn = navRef.current?.querySelector<HTMLElement>(`[data-cat="${activeCat}"]`);
    btn?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [activeCat]);

  const jump = (id: string) => {
    setActiveCat(id);
    if (!preview) track(r.slug, "category", { id, t: tableCode });
    document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const open = (i: PublicItem) => {
    setOpenItem(i);
    if (!preview) track(r.slug, "item", { id: i.id, t: tableCode });
  };
  const orderFor = (i: PublicItem): OrderControl => {
    if (!ordering) return null;
    if (i.variants.length) {
      const qty = cart.filter((l) => l.itemId === i.id).reduce((n, l) => n + l.qty, 0);
      return { qty, hasOptions: true, onAdd: () => open(i), onInc: () => open(i), onDec: () => open(i) };
    }
    const qty = qtyOf(i.id, null);
    return { qty, hasOptions: false, onAdd: () => setQty(i.id, null, 1), onInc: () => setQty(i.id, null, qty + 1), onDec: () => setQty(i.id, null, qty - 1) };
  };

  const telHref = r.mobile ? `tel:${r.mobile.replace(/[^\d+]/g, "")}` : null;
  const waNumber = r.whatsapp.replace(/\D/g, "");
  const waHref = waNumber ? `https://wa.me/${waNumber.length === 10 ? "91" + waNumber : waNumber}` : null;
  const showImages = theme.showImages;
  const cover = r.cover?.url;
  const narrow = previewWidth === "mobile";

  const setLanguage = (v: LangCode) => {
    setLang(v);
    if (!preview) localStorage.setItem(`skqr-lang-${r.slug}`, v);
  };
  const barBg = theme.headerStyle === "cover" && cover
    ? `linear-gradient(rgba(0,0,0,.45), rgba(0,0,0,.45)), url("${imgUrl(cover, 800)}") center / cover`
    : `linear-gradient(135deg, ${theme.primaryColor}, ${mix(theme.primaryColor, "#000000", 0.35)})`;
  const moreItem = "flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold hover:bg-black/5";

  const header = (
    <header className="relative">
      <div className="h-16 w-full" style={{ background: barBg }}>
        <div className={cn("relative mx-auto flex h-full max-w-3xl items-center gap-3 px-4", narrow && "max-w-none")}>
          {r.logo?.url ? (
            <img src={imgUrl(r.logo.url, 200)} alt={`${r.name} logo`} width={80} height={80} className="size-20 shrink-0 self-start rounded-2xl border-4 bg-white object-contain shadow-md mt-2" style={{ borderColor: "var(--m-bg)" }} />
          ) : (
            <div className="mt-2 flex size-20 shrink-0 self-start items-center justify-center rounded-2xl border-4 text-3xl font-bold text-white shadow-md" style={{ background: "var(--m-primary)", borderColor: "var(--m-bg)" }}>
              {r.name.charAt(0)}
            </div>
          )}
          <h1 className={cn("line-clamp-2 min-w-0 flex-1 font-extrabold leading-tight text-white drop-shadow", r.name.length > 18 ? "text-lg sm:text-2xl" : "text-2xl")} style={{ fontFamily: "var(--m-heading-font)" }}>{r.name}</h1>
          {waHref && (
            <a href={waHref} target="_blank" rel="noopener noreferrer" aria-label={ui(lang, "whatsapp")} className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#25D366] text-white shadow">
              <MessageCircle className="size-5" />
            </a>
          )}
          <div className="relative shrink-0">
            <button type="button" aria-label="More options" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)} className="flex size-10 cursor-pointer items-center justify-center rounded-xl bg-black/20 text-white">
              <MoreVertical className="size-5" />
            </button>
            {showMore && (
              <>
                <div className="fixed inset-0 z-30" aria-hidden onClick={() => setShowMore(false)} />
                <div role="menu" aria-label="More options" className="absolute right-0 top-12 z-40 w-64 rounded-2xl border p-1.5 shadow-xl" style={{ background: "var(--m-card)", borderColor: "var(--m-border)", color: text }}>
                  <button type="button" role="menuitem" className={moreItem} onClick={() => { setShowMore(false); setShowInfo(true); }}>
                    <Info className="size-4" />
                    <span className="flex-1">{ui(lang, "about")}</span>
                    <b suppressHydrationWarning className={cn("text-xs", openNow ? "text-green-600" : "text-red-600")}>{openNow ? ui(lang, "open") : ui(lang, "closed")}</b>
                  </button>
                  {telHref && <a role="menuitem" href={telHref} className={moreItem}><Phone className="size-4" />{ui(lang, "call")}</a>}
                  {r.mapsUrl && <a role="menuitem" href={r.mapsUrl} target="_blank" rel="noopener noreferrer" className={moreItem}><MapPin className="size-4" />{ui(lang, "directions")}</a>}
                  {languages.length > 1 && (
                    <label className="flex h-11 items-center gap-3 px-3 text-sm font-semibold">
                      <Languages className="size-4 shrink-0" />
                      <select
                        aria-label={ui(lang, "language")}
                        value={lang}
                        onChange={(e) => { setLanguage(e.target.value as LangCode); setShowMore(false); }}
                        className="h-9 min-w-0 flex-1 cursor-pointer rounded-lg border px-2 text-sm"
                        style={{ background: "var(--m-card)", borderColor: "var(--m-border)", color: text }}
                      >
                        {LANGS.filter((l) => languages.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
      <div className={cn("mx-auto flex h-7 max-w-3xl items-start justify-end px-4 pt-1.5", narrow && "max-w-none")}>
        {tableLabel && (
          <span className="rounded-full px-3 py-0.5 text-sm font-semibold" style={{ background: "var(--m-secondary)", color: "var(--m-on-secondary)" }}>
            {ui(lang, "table")}: {tableLabel}
          </span>
        )}
      </div>
    </header>
  );

  const circles = photoLayout && showImages && !needle;

  return (
    <div className={cn(menuFontVars, "min-h-dvh", count > 0 ? "pb-36" : "pb-24", layout === "traditional" && "trad-border")} style={vars}>
      {layout === "traditional" && (
        <div aria-hidden className="h-3 w-full" style={{ background: `repeating-linear-gradient(45deg, ${theme.primaryColor} 0 10px, ${theme.secondaryColor} 10px 20px)` }} />
      )}
      {header}

      <div className="sticky top-0 z-20 mt-3 border-b backdrop-blur" style={{ background: `color-mix(in srgb, ${bg} 94%, transparent)`, borderColor: "var(--m-border)" }}>
        <div className={cn("mx-auto max-w-3xl px-4 pt-3", narrow && "max-w-none")}>
          <label className="relative block">
            <span className="sr-only">{ui(lang, "search")}</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 opacity-50" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={ui(lang, "search")}
              className="h-12 w-full rounded-full border pl-11 pr-4 text-base shadow-sm outline-none focus:ring-2"
              style={{ background: "var(--m-card)", borderColor: "var(--m-border)", color: text }}
            />
          </label>
          <nav ref={navRef} className="no-scrollbar -mx-4 mt-2 flex gap-1 overflow-x-auto px-3 pb-1" aria-label="Menu categories" data-testid={circles ? "category-circles" : undefined} data-compact={compact || undefined}>
            {visibleCats.map((c) => {
              const name = tr(c.name, c.translations, lang);
              const photo = catPhoto.get(c.id);
              const active = activeCat === c.id;
              return (
                <button
                  key={c.id}
                  data-cat={c.id}
                  type="button"
                  aria-current={active || undefined}
                  onClick={() => jump(c.id)}
                  className={cn("relative flex shrink-0 cursor-pointer flex-col items-center text-center", circles ? "w-[84px] px-1" : "px-3")}
                >
                  {circles && (
                    <span
                      className={cn("block overflow-hidden rounded-full transition-all duration-200", compact ? "mb-0 size-0 opacity-0" : "mb-1.5 size-[72px] border-[3px] shadow-sm")}
                      style={{ borderColor: active ? "var(--m-primary)" : "transparent", background: "color-mix(in srgb, var(--m-primary) 12%, var(--m-card))" }}
                    >
                      {photo ? (
                        <img src={imgUrl(photo, 160)} alt="" width={72} height={72} loading="lazy" decoding="async" className="size-full object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-2xl font-extrabold" style={{ color: "var(--m-primary)" }}>{name.charAt(0)}</span>
                      )}
                    </span>
                  )}
                  <span className={cn("line-clamp-2 py-1 text-[13px] font-semibold leading-tight", !active && "opacity-75")} style={active ? { color: "var(--m-primary)" } : undefined}>{name}</span>
                  <span aria-hidden className={cn("h-[3px] w-10 rounded-full transition-opacity", active && (compact || !circles) ? "opacity-100" : "opacity-0")} style={{ background: "var(--m-primary)" }} />
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <main className={cn("mx-auto max-w-3xl px-4", narrow && "max-w-none")}>
        {(diets.length > 1 || hasBest) && (
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filters">
            {(diets.length > 1 ? (["all", ...diets] as const) : []).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={diet === d}
                onClick={() => setDiet(d)}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold"
                style={diet === d ? { background: "var(--m-primary)", color: "#fff", borderColor: "var(--m-primary)" } : { borderColor: "var(--m-border)" }}
              >
                {d !== "all" && <FoodMark type={d} size={12} />}
                {ui(lang, d === "all" ? "all" : d)}
              </button>
            ))}
            {hasBest && (
              <button
                type="button"
                aria-pressed={onlyBest}
                onClick={() => setOnlyBest((v) => !v)}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold"
                style={onlyBest ? { background: "var(--m-primary)", color: "#fff", borderColor: "var(--m-primary)" } : { borderColor: "var(--m-border)" }}
              >
                <Star className="size-3.5" />{ui(lang, "bestseller")}
              </button>
            )}
          </div>
        )}

        {specials.length > 0 && !needle && (
          <section className="mt-6" aria-labelledby="specials-h">
            <h2 id="specials-h" className="mb-3 flex items-center gap-2 text-lg font-bold" style={{ fontFamily: "var(--m-heading-font)", color: "var(--m-primary)" }}>
              <Sparkles className="size-5" /> {ui(lang, "todaysSpecial")}
            </h2>
            <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
              {specials.map((i) => (
                <button key={i.id} type="button" onClick={() => open(i)} className="w-56 shrink-0 cursor-pointer snap-start overflow-hidden rounded-2xl text-left shadow-sm" style={{ background: "var(--m-card)", border: "1px solid var(--m-border)" }}>
                  {showImages && i.image?.url ? (
                    <img src={imgUrl(i.image.url, 320)} alt="" loading="lazy" className="h-32 w-full object-cover" />
                  ) : (
                    <div className="h-2" style={{ background: "var(--m-secondary)" }} />
                  )}
                  <div className="p-3">
                    <div className="flex items-center gap-1.5"><FoodMark type={i.foodType} size={13} /><span className="truncate font-semibold">{tr(i.name, i.translations, lang)}</span></div>
                    <div className="mt-1 text-sm"><Price item={i} layout="cards" /></div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {visibleCats.length === 0 && (
          <p className="py-16 text-center opacity-70">{ui(lang, "noResults")}</p>
        )}

        {visibleCats.map((c) => {
          const catItems = filtered.filter((i) => i.categoryId === c.id);
          const direct = catItems.filter((i) => !i.subcategoryId);
          const groups = c.subcategories.map((s) => ({ s, items: catItems.filter((i) => i.subcategoryId === s.id) })).filter((g) => g.items.length);
          const desc = tr(c.description, c.translations, lang, "description");
          const list = (items: PublicItem[]) => (
            <div className={cn(photoLayout && "grid grid-cols-2 gap-3 py-3 sm:grid-cols-3", photoLayout && narrow && "sm:grid-cols-2")}>
              {items.map((i) => <ItemRow key={i.id} item={i} lang={lang} layout={layout} showImages={showImages} showDescriptions={theme.showDescriptions} onOpen={open} order={orderFor(i)} />)}
            </div>
          );
          const closed = photoLayout && !!closedCats[c.id] && !needle;
          if (photoLayout) {
            return (
              <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-36" aria-labelledby={`h-${c.id}`}>
                <div aria-hidden className="-mx-4 h-2" style={{ background: `color-mix(in srgb, var(--m-border) 70%, transparent)` }} />
                {showImages && c.image?.url && !closed && <img src={imgUrl(c.image.url, 800)} alt="" loading="lazy" className="mt-4 h-28 w-full rounded-2xl object-cover" />}
                <button
                  type="button"
                  aria-expanded={!closed}
                  onClick={() => setClosedCats((p) => ({ ...p, [c.id]: !p[c.id] }))}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 pb-1 pt-4 text-left"
                >
                  <span className="min-w-0">
                    <h2 id={`h-${c.id}`} className="text-lg font-extrabold leading-tight" style={{ fontFamily: "var(--m-heading-font)", color: layout === "dark" ? "var(--m-primary)" : undefined }}>
                      {tr(c.name, c.translations, lang)} <span className="text-sm font-semibold opacity-50">({catItems.length})</span>
                    </h2>
                    {desc && <span className="mt-0.5 block text-xs opacity-65">{desc}</span>}
                  </span>
                  <ChevronDown className={cn("size-5 shrink-0 transition-transform", closed && "-rotate-90")} />
                </button>
                {!closed && (
                  <>
                    {direct.length > 0 && list(direct)}
                    {groups.map(({ s, items }) => (
                      <div key={s.id}>
                        <h3 className="mt-2 border-l-4 pl-2 text-sm font-bold uppercase tracking-wide opacity-80" style={{ borderColor: "var(--m-primary)" }}>
                          {tr(s.name, s.translations, lang)} <span className="font-normal opacity-60">· {items.length}</span>
                        </h3>
                        {list(items)}
                      </div>
                    ))}
                  </>
                )}
              </section>
            );
          }
          return (
            <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-36 pt-8" aria-labelledby={`h-${c.id}`}>
              {layout === "classic" ? (
                <div className="mb-3 text-center">
                  <h2 id={`h-${c.id}`} className="inline-flex items-center gap-3 text-xl font-bold uppercase tracking-[0.15em]" style={{ fontFamily: "var(--m-heading-font)", color: "var(--m-primary)" }}>
                    <span aria-hidden>—</span>{tr(c.name, c.translations, lang)}<span aria-hidden>—</span>
                  </h2>
                  {desc && <p className="mt-1 text-sm opacity-70">{desc}</p>}
                </div>
              ) : (
                <div className="mb-3">
                  <h2 id={`h-${c.id}`} className="text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>
                    {tr(c.name, c.translations, lang)} <span className="text-sm font-normal opacity-50">({catItems.length})</span>
                  </h2>
                  {desc && <p className="mt-0.5 text-sm opacity-70">{desc}</p>}
                </div>
              )}
              {direct.length > 0 && list(direct)}
              {groups.map(({ s, items }) => {
                const key = `${c.id}:${s.id}`;
                const isCollapsed = collapsed[key] && !needle;
                return (
                  <div key={s.id} className="mt-4">
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      onClick={() => setCollapsed((p) => ({ ...p, [key]: !p[key] }))}
                      className="mb-2 flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left font-semibold"
                      style={{ background: `color-mix(in srgb, ${theme.secondaryColor} ${dark ? 18 : 30}%, transparent)` }}
                    >
                      <span>{tr(s.name, s.translations, lang)} <span className="text-xs font-normal opacity-60">· {items.length}</span></span>
                      <ChevronDown className={cn("size-4 transition-transform", isCollapsed && "-rotate-90")} />
                    </button>
                    {!isCollapsed && list(items)}
                  </div>
                );
              })}
            </section>
          );
        })}

        <footer className="mt-12 border-t pt-6 text-center text-sm" style={{ borderColor: "var(--m-border)" }}>
          {theme.footerText && <p className="mb-3 font-medium">{theme.footerText}</p>}
          <p className="opacity-60">
            {ui(lang, "poweredBy")}{" "}
            <Link href="/" className="font-semibold underline-offset-2 hover:underline">S K Digital – Mahi Creation</Link>
          </p>
        </footer>
      </main>

      {!preview && visibleCats.length > 1 && !showCart && (
        <button
          type="button"
          onClick={() => setShowNav(true)}
          className="fixed right-4 z-40 inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-zinc-900 px-5 text-sm font-bold text-white shadow-2xl active:scale-95"
          style={{ bottom: ordering && count > 0 ? "calc(5.5rem + env(safe-area-inset-bottom))" : "calc(1.25rem + env(safe-area-inset-bottom))" }}
          aria-label={ui(lang, "browseMenu")}
        >
          <BookOpen className="size-4" />{ui(lang, "menu")}
        </button>
      )}
      {showNav && (
        <Sheet onClose={() => setShowNav(false)} label={ui(lang, "browseMenu")}>
          <h2 className="mb-2 text-lg font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>{ui(lang, "browseMenu")}</h2>
          <ul className="divide-y" style={{ borderColor: "var(--m-border)" }}>
            {visibleCats.map((c) => (
              <li key={c.id} style={{ borderColor: "var(--m-border)" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowNav(false);
                    setClosedCats((p) => ({ ...p, [c.id]: false }));
                    setTimeout(() => jump(c.id), 50);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 py-3 text-left"
                  style={activeCat === c.id ? { color: "var(--m-primary)", fontWeight: 700 } : undefined}
                >
                  <span>{tr(c.name, c.translations, lang)}</span>
                  <span className="text-sm opacity-60">{filtered.filter((i) => i.categoryId === c.id).length}</span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {openItem && <ItemSheet item={openItem} lang={lang} showImages={showImages} onClose={() => setOpenItem(null)} ordering={!!ordering} qtyOf={qtyOf} setQty={setQty} />}
      {ordering && count > 0 && !showCart && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
          <button
            type="button"
            onClick={() => setShowCart(true)}
            className="mx-auto flex h-14 w-full max-w-3xl cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 text-left text-white shadow-2xl active:scale-[0.99]"
            style={{ background: "var(--m-primary)" }}
          >
            <span className="flex items-center gap-3">
              <span className="relative"><ShoppingBag className="size-6" /><span className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full bg-white text-[11px] font-bold" style={{ color: "var(--m-primary)" }}>{count}</span></span>
              <span className="leading-tight"><span className="block text-xs opacity-85">{count} {ui(lang, "items")}</span><b className="text-base">{formatINR(subtotal)}</b></span>
            </span>
            <span className="flex items-center gap-1 font-semibold">{ui(lang, "viewOrder")}<ChevronRight className="size-5" /></span>
          </button>
        </div>
      )}
      {ordering && showCart && (
        <CartSheet
          restaurantName={r.name}
          slug={r.slug}
          settings={ordering}
          lines={resolved}
          items={menu.items}
          lang={lang}
          tableLabel={tableLabel ?? null}
          tableCode={tableCode ?? null}
          openNow={openNow}
          preview={preview}
          onQty={setQty}
          onClear={() => updateCart(() => [])}
          onClose={() => setShowCart(false)}
        />
      )}
      {showInfo && (
        <Sheet onClose={() => setShowInfo(false)} label={r.name}>
          <h2 className="text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>{r.name}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
            <span suppressHydrationWarning className={cn("rounded-full px-2.5 py-1", openNow ? "bg-green-600/10 text-green-700" : "bg-red-600/10 text-red-600")}>{openNow ? ui(lang, "open") : ui(lang, "closed")}</span>
            {allVeg && <span className="inline-flex items-center gap-1 rounded-full bg-green-600/10 px-2.5 py-1 text-green-700 dark:text-green-400"><Leaf className="size-3.5" />{ui(lang, "pureVeg")}</span>}
            <span className="rounded-full px-2.5 py-1" style={{ background: `color-mix(in srgb, ${theme.primaryColor} 12%, transparent)`, color: "var(--m-primary)" }}>{menu.items.length} {ui(lang, "dishes")}</span>
            {r.type && <span className="opacity-70">{r.type}</span>}
          </div>
          {r.description && <p className="mt-3 text-sm opacity-80">{r.description}</p>}
          <dl className="mt-4 space-y-3 text-sm">
            {(r.address || r.city) && (
              <div className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0" /><span>{[r.address, r.city, r.state, r.pincode].filter(Boolean).join(", ")}</span></div>
            )}
            <div className="flex gap-2">
              <Clock className="mt-0.5 size-4 shrink-0" />
              <span>
                {to12h(r.hours.open)} – {to12h(r.hours.close)}
                {r.hours.closedDays?.length > 0 && <> · {ui(lang, "closed")}: {r.hours.closedDays.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")}</>}
                {r.hours.note && <> · {r.hours.note}</>}
              </span>
            </div>
            {r.mobile && <div className="flex gap-2"><Phone className="mt-0.5 size-4 shrink-0" /><a href={telHref!} className="underline">{r.mobile}</a></div>}
          </dl>
        </Sheet>
      )}
    </div>
  );
}

function ItemSheet({ item, lang, showImages, onClose, ordering, qtyOf, setQty }: {
  item: PublicItem; lang: LangCode; showImages: boolean; onClose: () => void; ordering: boolean;
  qtyOf: (id: string, variant: string | null) => number; setQty: (id: string, variant: string | null, qty: number) => void;
}) {
  const name = tr(item.name, item.translations, lang);
  const desc = tr(item.description, item.translations, lang, "description");
  const canOrder = ordering && item.isAvailable;
  const options = item.variants.length ? item.variants.map((v) => ({ key: v.name as string | null, label: v.name, price: v.discountPrice ?? v.price, was: v.discountPrice != null ? v.price : null })) : [{ key: null as string | null, label: "", price: item.discountPrice ?? item.price, was: item.discountPrice != null ? item.price : null }];
  const inCart = options.reduce((n, o) => n + qtyOf(item.id, o.key), 0);
  return (
    <Sheet
      onClose={onClose}
      label={name}
      footer={canOrder && inCart > 0 ? (
        <button type="button" onClick={onClose} className="h-12 w-full cursor-pointer rounded-xl font-semibold text-white" style={{ background: "var(--m-primary)" }}>
          {ui(lang, "done")} · {inCart} {ui(lang, "inCart")}
        </button>
      ) : undefined}
    >
      {showImages && item.image?.url && <img src={imgUrl(item.image.url, 800)} alt={name} className="-mx-5 -mt-5 mb-4 aspect-[4/3] w-[calc(100%+2.5rem)] max-w-none object-cover sm:aspect-video" />}
      <div className="flex items-center gap-2"><FoodMark type={item.foodType} /><Tags item={item} lang={lang} /></div>
      <h2 className="mt-2 text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>{name}</h2>
      {lang !== "en" && name !== item.name && <p className="text-sm opacity-60">{item.name}</p>}
      {!canOrder && <div className="mt-2 text-lg"><Price item={item} layout="cards" /></div>}
      {desc && <p className="mt-3 text-sm leading-relaxed opacity-80">{desc}</p>}
      {canOrder && (
        <ul className="mt-4 divide-y rounded-2xl border" style={{ borderColor: "var(--m-border)", background: "var(--m-card)" }}>
          {options.map((o) => {
            const qty = qtyOf(item.id, o.key);
            return (
              <li key={o.key ?? "_"} className="flex items-center justify-between gap-3 px-4 py-3" style={{ borderColor: "var(--m-border)" }}>
                <div>
                  {o.label && <div className="font-semibold">{o.label}</div>}
                  <div className={cn(o.label ? "text-sm" : "text-lg font-semibold")}>
                    {o.was != null && <s className="mr-1 opacity-50">{formatINR(o.was)}</s>}
                    <span style={o.was != null ? { color: "var(--m-primary)" } : undefined}>{formatINR(o.price)}</span>
                  </div>
                </div>
                <QtyControl qty={qty} lang={lang} size="lg" itemName={o.label ? `${name} ${o.label}` : name} onAdd={() => setQty(item.id, o.key, 1)} onInc={() => setQty(item.id, o.key, qty + 1)} onDec={() => setQty(item.id, o.key, qty - 1)} />
              </li>
            );
          })}
        </ul>
      )}
      {(item.dietary.length > 0 || item.allergens.length > 0) && (
        <div className="mt-4 space-y-1 text-sm">
          {item.dietary.length > 0 && <p><b>Dietary:</b> {item.dietary.join(", ")}</p>}
          {item.allergens.length > 0 && <p><b>Allergens:</b> {item.allergens.join(", ")}</p>}
        </div>
      )}
    </Sheet>
  );
}
