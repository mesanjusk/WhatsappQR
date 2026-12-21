"use client";

import * as React from "react";
import Link from "next/link";
import { Clock, Flame, Info, MapPin, MessageCircle, Phone, Search, Sparkles, Star, X, ChevronDown, ChefHat } from "lucide-react";
import type { PublicItem, PublicMenu } from "@/lib/public-menu";
import type { FoodType, LangCode, MenuLayout } from "@/lib/types";
import { LANGS, tr, ui } from "@/lib/i18n";
import { formatINR, imgUrl, isOpenNow, to12h } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FoodMark } from "./food-mark";
import { menuFontVars } from "./menu-fonts";

const FONT_VAR: Record<string, string> = { modern: "var(--mf-modern)", elegant: "var(--mf-elegant)", friendly: "var(--mf-friendly)", classic: "var(--mf-classic)" };

function mix(hex: string, other: string, amount: number) {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ch = (n: number, s: number) => (n >> s) & 255;
  const m = (s: number) => Math.round(ch(a, s) * (1 - amount) + ch(b, s) * amount);
  return `#${[m(16), m(8), m(0)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function track(slug: string, type: "visit" | "category" | "item", extra: Record<string, string | null | undefined> = {}) {
  try {
    const payload = JSON.stringify({ slug, type, ...extra });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track", new Blob([payload], { type: "application/json" }));
    else fetch("/api/track", { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true });
  } catch {
    /* analytics must never break the menu */
  }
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

function ItemRow({ item, lang, layout, showImages, showDescriptions, onOpen }: {
  item: PublicItem; lang: LangCode; layout: MenuLayout; showImages: boolean; showDescriptions: boolean; onOpen: (i: PublicItem) => void;
}) {
  const name = tr(item.name, item.translations, lang);
  const desc = tr(item.description, item.translations, lang, "description");
  const img = showImages && item.image?.url;
  const dim = !item.isAvailable ? "opacity-55" : "";

  if (layout === "classic" || layout === "minimal") {
    return (
      <button type="button" onClick={() => onOpen(item)} className={cn("block w-full cursor-pointer py-3 text-left", dim, layout === "minimal" && "border-b border-[var(--m-border)] py-2.5")}>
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
    );
  }

  // cards, dark, traditional: photo cards
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      className={cn("flex w-full cursor-pointer gap-3 rounded-2xl p-3 text-left shadow-sm transition active:scale-[0.99]", dim)}
      style={{ background: "var(--m-card)", border: "1px solid var(--m-border)" }}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <FoodMark type={item.foodType} size={14} />
          <Tags item={item} lang={lang} />
        </div>
        <h3 className="mt-1 font-semibold leading-snug" style={{ fontFamily: "var(--m-heading-font)" }}>{name}</h3>
        <div className="mt-1"><Price item={item} layout={layout} /></div>
        {showDescriptions && desc && <p className="mt-1 line-clamp-2 text-sm opacity-70">{desc}</p>}
      </div>
      {img && (
        <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-black/5 sm:size-28">
          <img src={imgUrl(item.image!.url, 240)} alt={name} width={112} height={112} loading="lazy" decoding="async" className="size-full object-cover" />
        </div>
      )}
    </button>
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
  const navRef = React.useRef<HTMLDivElement>(null);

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
      if (!needle) return true;
      return [i.name, i.description, i.translations?.hi?.name, i.translations?.mr?.name].some((s) => s?.toLowerCase().includes(needle));
    },
    [diet, needle],
  );
  const filtered = menu.items.filter(matches);
  const specials = filtered.filter((i) => i.isTodaySpecial);
  const diets = (["veg", "nonveg", "egg"] as FoodType[]).filter((d) => menu.items.some((i) => i.foodType === d));
  const visibleCats = menu.categories.filter((c) => filtered.some((i) => i.categoryId === c.id));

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

  const telHref = r.mobile ? `tel:${r.mobile.replace(/[^\d+]/g, "")}` : null;
  const waNumber = r.whatsapp.replace(/\D/g, "");
  const waHref = waNumber ? `https://wa.me/${waNumber.length === 10 ? "91" + waNumber : waNumber}` : null;
  const showImages = theme.showImages;
  const cover = r.cover?.url;
  const narrow = previewWidth === "mobile";

  const header = (
    <header className={cn("relative", layout === "traditional" && "pb-2")}>
      {theme.headerStyle === "cover" && (
        <div className="relative h-44 w-full overflow-hidden sm:h-60" style={{ background: `linear-gradient(135deg, ${theme.primaryColor}, ${theme.secondaryColor})` }}>
          {cover && <img src={imgUrl(cover, 1200)} alt="" className="size-full object-cover" fetchPriority="high" />}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
        </div>
      )}
      <div className={cn("relative mx-auto max-w-3xl px-4", theme.headerStyle === "cover" ? "-mt-12" : "pt-6", theme.headerStyle === "centered" && "text-center")}>
        <div className={cn("flex gap-3", theme.headerStyle === "centered" ? "flex-col items-center" : theme.headerStyle === "cover" ? "flex-col items-start" : "items-end")}>
          {r.logo?.url ? (
            <img src={imgUrl(r.logo.url, 200)} alt={`${r.name} logo`} width={80} height={80} className="size-20 shrink-0 rounded-2xl border-4 bg-white object-contain shadow-md" style={{ borderColor: "var(--m-bg)" }} />
          ) : (
            <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl border-4 text-3xl font-bold text-white shadow-md" style={{ background: "var(--m-primary)", borderColor: "var(--m-bg)" }}>
              {r.name.charAt(0)}
            </div>
          )}
          <div className="min-w-0 pb-1">
            <h1 className="text-2xl font-bold leading-tight sm:text-3xl" style={{ fontFamily: "var(--m-heading-font)" }}>{r.name}</h1>
            <div className={cn("mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm opacity-80", theme.headerStyle === "centered" && "justify-center")}>
              {r.type && <span>{r.type}</span>}
              {r.city && <span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{r.city}</span>}
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3.5" />
                <b suppressHydrationWarning className={openNow ? "text-green-600" : "text-red-600"}>{openNow ? ui(lang, "open") : ui(lang, "closed")}</b>
                {to12h(r.hours.open)} – {to12h(r.hours.close)}
              </span>
            </div>
          </div>
        </div>
        {tableLabel && (
          <div className="mt-3 inline-flex rounded-full px-3 py-1 text-sm font-semibold" style={{ background: "var(--m-secondary)", color: "var(--m-on-secondary)" }}>
            {ui(lang, "table")}: {tableLabel}
          </div>
        )}
        <div className={cn("mt-4 flex flex-wrap gap-2", theme.headerStyle === "centered" && "justify-center")}>
          {telHref && <a href={telHref} className="inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white" style={{ background: "var(--m-primary)" }}><Phone className="size-4" />{ui(lang, "call")}</a>}
          {waHref && <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-semibold text-white"><MessageCircle className="size-4" />{ui(lang, "whatsapp")}</a>}
          {r.mapsUrl && <a href={r.mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold" style={{ borderColor: "var(--m-border)" }}><MapPin className="size-4" />{ui(lang, "directions")}</a>}
          <button type="button" onClick={() => setShowInfo(true)} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold" style={{ borderColor: "var(--m-border)" }}><Info className="size-4" />{ui(lang, "about")}</button>
        </div>
      </div>
    </header>
  );

  return (
    <div className={cn(menuFontVars, "min-h-dvh pb-10", layout === "traditional" && "trad-border")} style={vars}>
      {layout === "traditional" && (
        <div aria-hidden className="h-3 w-full" style={{ background: `repeating-linear-gradient(45deg, ${theme.primaryColor} 0 10px, ${theme.secondaryColor} 10px 20px)` }} />
      )}
      {header}

      <div className={cn("z-20 mt-4 border-b backdrop-blur", preview ? "sticky top-0" : "sticky top-0")} style={{ background: `color-mix(in srgb, ${bg} 92%, transparent)`, borderColor: "var(--m-border)" }}>
        <div className="mx-auto max-w-3xl px-4 pt-3">
          <div className="flex gap-2">
            <label className="relative flex-1">
              <span className="sr-only">{ui(lang, "search")}</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 opacity-50" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={ui(lang, "search")}
                className="h-11 w-full rounded-full border pl-9 pr-3 text-base outline-none focus:ring-2"
                style={{ background: "var(--m-card)", borderColor: "var(--m-border)", color: text }}
              />
            </label>
            {languages.length > 1 && (
              <select
                aria-label={ui(lang, "language")}
                value={lang}
                onChange={(e) => {
                  const v = e.target.value as LangCode;
                  setLang(v);
                  if (!preview) localStorage.setItem(`skqr-lang-${r.slug}`, v);
                }}
                className="h-11 cursor-pointer rounded-full border px-3 text-sm font-medium"
                style={{ background: "var(--m-card)", borderColor: "var(--m-border)", color: text }}
              >
                {LANGS.filter((l) => languages.includes(l.code)).map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
              </select>
            )}
          </div>
          {diets.length > 1 && (
            <div className="mt-2 flex gap-2" role="group" aria-label="Food type filter">
              {(["all", ...diets] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={diet === d}
                  onClick={() => setDiet(d)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold"
                  style={diet === d ? { background: "var(--m-primary)", color: "#fff", borderColor: "var(--m-primary)" } : { borderColor: "var(--m-border)" }}
                >
                  {d !== "all" && <FoodMark type={d} size={12} />}
                  {ui(lang, d === "all" ? "all" : d)}
                </button>
              ))}
            </div>
          )}
          <nav ref={navRef} className="no-scrollbar -mx-4 mt-2 flex gap-1 overflow-x-auto px-4 pb-2" aria-label="Menu categories">
            {visibleCats.map((c) => (
              <button
                key={c.id}
                data-cat={c.id}
                type="button"
                onClick={() => jump(c.id)}
                className="shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors"
                style={activeCat === c.id ? { background: "var(--m-primary)", color: "#fff" } : { opacity: 0.75 }}
              >
                {tr(c.name, c.translations, lang)}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className={cn("mx-auto max-w-3xl px-4", narrow && "max-w-none")}>
        {specials.length > 0 && !needle && (
          <section className="mt-6" aria-labelledby="specials-h">
            <h2 id="specials-h" className="mb-3 flex items-center gap-2 text-lg font-bold" style={{ fontFamily: "var(--m-heading-font)", color: "var(--m-primary)" }}>
              <Sparkles className="size-5" /> {ui(lang, "todaysSpecial")}
            </h2>
            <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
              {specials.map((i) => (
                <button key={i.id} type="button" onClick={() => open(i)} className="w-56 shrink-0 cursor-pointer snap-start overflow-hidden rounded-2xl text-left shadow-sm" style={{ background: "var(--m-card)", border: "1px solid var(--m-border)" }}>
                  {showImages && i.image?.url ? (
                    <img src={imgUrl(i.image.url, 480)} alt="" loading="lazy" className="h-32 w-full object-cover" />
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
            <div className={cn(layout === "classic" || layout === "minimal" ? "" : "grid gap-3", (layout === "cards" || layout === "dark" || layout === "traditional") && !narrow && "md:grid-cols-2")}>
              {items.map((i) => <ItemRow key={i.id} item={i} lang={lang} layout={layout} showImages={showImages} showDescriptions={theme.showDescriptions} onOpen={open} />)}
            </div>
          );
          return (
            <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-44 pt-8" aria-labelledby={`h-${c.id}`}>
              {layout === "classic" || layout === "traditional" ? (
                <div className="mb-3 text-center">
                  <h2 id={`h-${c.id}`} className="inline-flex items-center gap-3 text-xl font-bold uppercase tracking-[0.15em]" style={{ fontFamily: "var(--m-heading-font)", color: "var(--m-primary)" }}>
                    <span aria-hidden>{layout === "traditional" ? "❁" : "—"}</span>{tr(c.name, c.translations, lang)}<span aria-hidden>{layout === "traditional" ? "❁" : "—"}</span>
                  </h2>
                  {desc && <p className="mt-1 text-sm opacity-70">{desc}</p>}
                </div>
              ) : (
                <div className="mb-3">
                  {showImages && c.image?.url && layout !== "minimal" && <img src={imgUrl(c.image.url, 900)} alt="" loading="lazy" className="mb-3 h-28 w-full rounded-2xl object-cover" />}
                  <h2 id={`h-${c.id}`} className="text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)", color: layout === "dark" ? "var(--m-primary)" : undefined }}>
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

      {openItem && <ItemSheet item={openItem} lang={lang} showImages={showImages} onClose={() => setOpenItem(null)} />}
      {showInfo && (
        <Sheet onClose={() => setShowInfo(false)} label={r.name}>
          <h2 className="text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>{r.name}</h2>
          {r.description && <p className="mt-2 text-sm opacity-80">{r.description}</p>}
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

function Sheet({ children, onClose, label }: { children: React.ReactNode; onClose: () => void; label: string }) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={label}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl p-5 shadow-2xl sm:rounded-3xl" style={{ background: "var(--m-bg)", color: "var(--m-text)" }}>
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/40 text-white">
          <X className="size-4" />
        </button>
        {children}
      </div>
    </div>
  );
}

function ItemSheet({ item, lang, showImages, onClose }: { item: PublicItem; lang: LangCode; showImages: boolean; onClose: () => void }) {
  const name = tr(item.name, item.translations, lang);
  const desc = tr(item.description, item.translations, lang, "description");
  return (
    <Sheet onClose={onClose} label={name}>
      {showImages && item.image?.url && <img src={imgUrl(item.image.url, 900)} alt={name} className="-mx-5 -mt-5 mb-4 h-56 w-[calc(100%+2.5rem)] max-w-none object-cover" />}
      <div className="flex items-center gap-2"><FoodMark type={item.foodType} /><Tags item={item} lang={lang} /></div>
      <h2 className="mt-2 text-xl font-bold" style={{ fontFamily: "var(--m-heading-font)" }}>{name}</h2>
      {lang !== "en" && name !== item.name && <p className="text-sm opacity-60">{item.name}</p>}
      <div className="mt-2 text-lg"><Price item={item} layout="cards" /></div>
      {desc && <p className="mt-3 text-sm leading-relaxed opacity-80">{desc}</p>}
      {(item.dietary.length > 0 || item.allergens.length > 0) && (
        <div className="mt-4 space-y-1 text-sm">
          {item.dietary.length > 0 && <p><b>Dietary:</b> {item.dietary.join(", ")}</p>}
          {item.allergens.length > 0 && <p><b>Allergens:</b> {item.allergens.join(", ")}</p>}
        </div>
      )}
    </Sheet>
  );
}
