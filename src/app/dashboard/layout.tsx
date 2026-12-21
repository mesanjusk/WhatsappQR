import { formatPhone } from "@/lib/phone";
import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { Providers } from "@/components/providers";
import { tenantForPage } from "@/lib/auth/guards";
import { ExitAdminView } from "@/components/dashboard/exit-admin-view";
import { SUB_STATUS_LABEL } from "@/lib/subscription-status";
import type { StaffPermission } from "@/lib/types";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s | SK QR Menu" }, robots: { index: false } };

const NAV: (NavItem & { perm?: StaffPermission; ownerOnly?: boolean })[] = [
  { href: "/dashboard", label: "Overview", short: "Home", icon: "LayoutDashboard", exact: true, tab: true },
  { href: "/dashboard/manage", label: "Menu Management", icon: "FileSpreadsheet" },
  { href: "/dashboard/categories", label: "Categories", icon: "FolderTree" },
  { href: "/dashboard/subcategories", label: "Subcategories", icon: "Layers" },
  { href: "/dashboard/menu", label: "Menu Items", short: "Dishes", icon: "UtensilsCrossed", tab: true },
  { href: "/dashboard/specials", label: "Today's Specials", short: "Specials", icon: "Star", tab: true },
  { href: "/dashboard/qr", label: "QR Codes", short: "QR", icon: "QrCode", tab: true },
  { href: "/dashboard/ordering", label: "WhatsApp Ordering", icon: "ShoppingBag", perm: "profile.edit" },
  { href: "/dashboard/appearance", label: "Appearance", icon: "Palette", perm: "appearance.edit" },
  { href: "/dashboard/analytics", label: "Analytics", icon: "BarChart3", perm: "analytics.view" },
  { href: "/dashboard/profile", label: "Restaurant Profile", icon: "Building2" },
  { href: "/dashboard/staff", label: "Staff Management", icon: "Users", ownerOnly: true },
  { href: "/dashboard/subscription", label: "Subscription", icon: "Receipt" },
  { href: "/dashboard/settings", label: "Settings", icon: "Settings" },
];

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const t = await tenantForPage();
  const nav = NAV.filter((n) => (!n.perm || t.can(n.perm)) && (!n.ownerOnly || t.isOwner)).map(({ perm: _p, ownerOnly: _o, ...n }) => (void _p, void _o, n));
  const s = t.subState;
  const banners: React.ReactNode[] = [];
  if (t.user.role === "SUPER_ADMIN") banners.push(<ExitAdminView key="admin" name={t.restaurant.name} />);
  if (t.restaurant.status === "suspended") banners.push(<Banner key="susp" tone="red">This restaurant is suspended. Customers see a “temporarily unavailable” page.</Banner>);
  if (t.readOnlyReason) banners.push(<Banner key="ro" tone="red">{t.readOnlyReason}</Banner>);
  else if (s.status === "expired" || s.status === "suspended") banners.push(<Banner key="exp" tone="red">Subscription {SUB_STATUS_LABEL[s.status].toLowerCase()}. Please contact S K Digital to renew. Your data is safe.</Banner>);
  else if (s.status === "expiring_soon") banners.push(<Banner key="soon" tone="amber">{s.inGrace ? "Your subscription has expired – you are in the grace period." : `Your subscription expires in ${s.daysLeft} day(s).`} Contact S K Digital to renew.</Banner>);

  return (
    <Providers>
      <AppShell
        nav={nav}
        user={{ name: t.user.name, email: t.user.phone ? formatPhone(t.user.phone) : t.user.email, role: t.user.role === "SUPER_ADMIN" ? "Super Admin" : t.isOwner ? "Owner" : "Staff" }}
        context={<span className="truncate text-sm font-semibold">{t.restaurant.name}</span>}
        banner={banners.length ? <div>{banners}</div> : undefined}
        searchHref="/dashboard/menu"
        searchPlaceholder="Search dishes…"
      >
        {children}
      </AppShell>
    </Providers>
  );
}

function Banner({ tone, children }: { tone: "red" | "amber"; children: React.ReactNode }) {
  return <div className={tone === "red" ? "bg-red-600 px-4 py-2 text-center text-sm font-medium text-white" : "bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-900"}>{children}</div>;
}
