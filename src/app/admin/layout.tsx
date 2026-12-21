import type { Metadata } from "next";
import { AppShell, type NavItem } from "@/components/shell/app-shell";
import { Providers } from "@/components/providers";
import { superAdminForPage } from "@/lib/auth/guards";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | SK QR Menu Admin" }, robots: { index: false } };

const nav: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "LayoutDashboard", exact: true },
  { href: "/admin/restaurants", label: "Restaurants", icon: "Store" },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: "CreditCard" },
  { href: "/admin/analytics", label: "Analytics", icon: "BarChart3" },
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
