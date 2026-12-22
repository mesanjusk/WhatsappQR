"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  BarChart3, Ellipsis, Building2, CreditCard, FileSpreadsheet, FolderTree, Images, Layers, LayoutDashboard, Menu, Moon, PanelLeftClose, PanelLeftOpen,
  Palette, QrCode, Receipt, Search, Settings, ShoppingBag, Star, Store, Sun, Users, UtensilsCrossed, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LogoutButton } from "./logout-button";

const ICONS = { BarChart3, Building2, CreditCard, FileSpreadsheet, FolderTree, Images, Layers, LayoutDashboard, Palette, QrCode, Receipt, Settings, ShoppingBag, Star, Store, Users, UtensilsCrossed };
export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  exact?: boolean;
  /** Shown in the phone bottom tab bar (max 4); the rest live under "More". */
  tab?: boolean;
  /** Short label for the bottom tab bar. */
  short?: string;
};

export function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 font-bold">
      <img src="/favicon.svg" alt="" className="size-8" />
      {!collapsed && (
        <span className="leading-tight">
          SK QR Menu
          <span className="block text-[10px] font-medium text-muted-foreground">by S K Digital</span>
        </span>
      )}
    </Link>
  );
}

export function AppShell({
  nav, children, user, banner, context, searchPlaceholder, searchHref,
}: {
  nav: NavItem[];
  children: React.ReactNode;
  user: { name: string; email: string; role: string };
  banner?: React.ReactNode;
  context?: React.ReactNode;
  searchPlaceholder?: string;
  searchHref?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => {
    // Sync client-only state (localStorage / theme) after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    setCollapsed(localStorage.getItem("skqr-sidebar") === "1");
  }, []);

  const isActive = (n: NavItem) => (n.exact ? pathname === n.href : pathname === n.href || pathname.startsWith(n.href + "/"));
  const tabs = (nav.some((n) => n.tab) ? nav.filter((n) => n.tab) : nav).slice(0, 4);
  const moreActive = !tabs.some(isActive) && nav.some(isActive);
  React.useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);
  // Close the "More" sheet whenever the route changes.
  const [lastPath, setLastPath] = React.useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setMobileOpen(false);
  }
  const links = (small: boolean) =>
    nav.map((n) => {
      const Icon = ICONS[n.icon];
      return (
        <Link
          key={n.href}
          href={n.href}
          title={small ? n.label : undefined}
          aria-current={isActive(n) ? "page" : undefined}
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors lg:min-h-0",
            isActive(n) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            small && "justify-center px-2",
          )}
        >
          <Icon className="size-4 shrink-0" />
          {!small && <span className="truncate">{n.label}</span>}
        </Link>
      );
    });

  return (
    <div className="flex min-h-dvh">
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-card transition-[width] lg:flex", collapsed ? "w-[68px]" : "w-64")}>
        <div className="flex h-16 items-center justify-between border-b px-4">
          <Brand collapsed={collapsed} />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Main">{links(collapsed)}</nav>
        <div className="border-t p-3">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={() => {
              setCollapsed(!collapsed);
              localStorage.setItem("skqr-sidebar", collapsed ? "0" : "1");
            }}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen /> : <><PanelLeftClose /> Collapse</>}
          </Button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="All pages">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-2xl bg-card shadow-2xl">
            <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-muted" aria-hidden />
            <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
              <Brand />
              <Button variant="ghost" size="icon" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X /></Button>
            </div>
            <div className="border-b px-4 py-3 text-sm">
              <div className="font-medium">{user.name}</div>
              <div className="text-xs text-muted-foreground">{user.role}{user.email ? ` · ${user.email}` : ""}</div>
            </div>
            <nav className="grid flex-1 grid-cols-1 gap-1 overflow-y-auto p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" aria-label="All pages">{links(false)}</nav>
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card/90 px-3 backdrop-blur sm:px-4 lg:h-16 lg:gap-3">
          <Button variant="ghost" size="icon" className="hidden sm:inline-flex lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
          <span className="lg:hidden">{context ? <img src="/favicon.svg" alt="" className="size-7 shrink-0" /> : <Brand />}</span>
          <div className="min-w-0 flex-1 lg:flex-none">{context}</div>
          {searchHref && (
            <form
              className="ml-auto hidden max-w-xs flex-1 md:block"
              onSubmit={(e) => {
                e.preventDefault();
                const q = new FormData(e.currentTarget).get("q");
                router.push(`${searchHref}?q=${encodeURIComponent(String(q || ""))}`);
              }}
            >
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input name="q" placeholder={searchPlaceholder ?? "Search…"} className="h-9 w-full rounded-lg border bg-background pl-9 pr-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              </div>
            </form>
          )}
          <div className={cn("flex shrink-0 items-center gap-1", !searchHref && "lg:ml-auto")}>
            <Button variant="ghost" size="icon" className="lg:size-8" aria-label="Toggle dark mode" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
              {mounted && theme === "dark" ? <Sun /> : <Moon />}
            </Button>
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium leading-tight">{user.name}</div>
              <div className="text-xs text-muted-foreground">{user.role}</div>
            </div>
            <LogoutButton compact />
          </div>
        </header>
        {banner}
        <main className="min-w-0 flex-1 p-4 pb-[calc(5rem+env(safe-area-inset-bottom))] md:p-6 md:pb-[calc(5rem+env(safe-area-inset-bottom))] lg:p-8">{children}</main>
      </div>

      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}
      >
        {tabs.map((n) => {
          const Icon = ICONS[n.icon];
          const active = isActive(n);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? "page" : undefined}
              className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-primary" : "text-muted-foreground")}
            >
              <span className={cn("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-primary/10")}>
                <Icon className="size-5" />
              </span>
              <span className="max-w-full truncate px-1">{n.short ?? n.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="More pages"
          aria-expanded={mobileOpen}
          className={cn("flex h-16 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-medium", moreActive ? "text-primary" : "text-muted-foreground")}
        >
          <span className={cn("flex h-7 w-12 items-center justify-center rounded-full", moreActive && "bg-primary/10")}>
            <Ellipsis className="size-5" />
          </span>
          More
        </button>
      </nav>
    </div>
  );
}
