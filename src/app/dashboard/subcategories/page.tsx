import { tenantForPage } from "@/lib/auth/guards";
import { SubcategoriesClient } from "./subcategories-client";

export const metadata = { title: "Subcategories" };

export default async function SubcategoriesPage() {
  const t = await tenantForPage();
  return <SubcategoriesClient canEdit={t.can("categories.edit") && !t.readOnlyReason} />;
}
