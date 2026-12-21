import { tenantForPage } from "@/lib/auth/guards";
import { CategoriesClient } from "./categories-client";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const t = await tenantForPage();
  return <CategoriesClient canEdit={t.can("categories.edit") && !t.readOnlyReason} />;
}
