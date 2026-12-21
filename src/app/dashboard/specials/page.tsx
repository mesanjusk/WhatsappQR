import { tenantForPage } from "@/lib/auth/guards";
import { SpecialsClient } from "./specials-client";

export const metadata = { title: "Today's Specials" };

export default async function SpecialsPage() {
  const t = await tenantForPage();
  return <SpecialsClient canEdit={(t.can("menu.edit") || t.can("availability.edit")) && !t.readOnlyReason} />;
}
