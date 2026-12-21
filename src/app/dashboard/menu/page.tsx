import { tenantForPage } from "@/lib/auth/guards";
import { MenuItemsClient } from "./menu-client";

export const metadata = { title: "Menu Items" };

export default async function MenuItemsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const sp = await searchParams;
  const t = await tenantForPage();
  const ro = !!t.readOnlyReason;
  return <MenuItemsClient key={`${sp.q ?? ""}|${sp.status ?? ""}`} canEdit={t.can("menu.edit") && !ro} canQuick={(t.can("menu.edit") || t.can("availability.edit")) && !ro} multilingual={t.limits.multilingual} />;
}
