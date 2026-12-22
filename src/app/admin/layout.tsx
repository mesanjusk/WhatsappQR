import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { Providers } from "@/components/providers";
import { superAdminForPage } from "@/lib/auth/guards";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | SK QR Menu Admin" }, robots: { index: false } };

const nav: NavItem[] = [
  { href: "/admin", label: "Dashboard", short: "Home", icon: "LayoutDashboard", exact: true, tab: true },
  { href: "/admin/restaurants", label: "Restaurants", icon: "Store", tab: true },
  { href: "/admin/subscriptions", label: "Subscriptions", short: "Plans", icon: "CreditCard", tab: true },
  { href: "/admin/analytics", label: "Analytics", icon: "BarChart3", tab: true },
  { href: "/admin/photo-library", label: "Photo library", icon: "Images" },
  { href: "/admin/settings", label: "Settings", icon: "Settings" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await superAdminForPage();
  return (
    <Providers>
      <AppShell nav={nav} user={{ name: user.name, email: user.email, role: "Super Admin" }} searchHref="/admin/restaurants" searchPlaceholder="Search restaurants…">
        {children}
      </AppShell>
    </Providers>
  );
}
