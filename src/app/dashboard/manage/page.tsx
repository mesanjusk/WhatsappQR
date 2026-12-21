import { tenantForPage } from "@/lib/auth/guards";
import { ManageClient } from "./manage-client";

export const metadata = { title: "Menu Management" };

export default async function ManagePage() {
  const t = await tenantForPage();
  const reason = !t.limits.importExport
    ? "Menu import is not included in your plan."
    : t.readOnlyReason
      ? t.readOnlyReason
      : !t.can("menu.edit")
        ? "You don't have permission to edit the menu."
        : undefined;
  return <ManageClient canImport={!reason} cannotImportReason={reason} isOwner={t.isOwner} restaurantName={t.restaurant.name} />;
}
