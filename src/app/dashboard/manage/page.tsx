import { tenantForPage } from "@/lib/auth/guards";
import { ManageClient } from "./manage-client";

export const metadata = { title: "Menu Management" };

export default async function ManagePage() {
  const t = await tenantForPage();
  return <ManageClient canImport={t.can("menu.edit") && !t.readOnlyReason && t.limits.importExport} isOwner={t.isOwner} />;
}
