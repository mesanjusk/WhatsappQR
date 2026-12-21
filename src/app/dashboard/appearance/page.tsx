import { tenantForPage } from "@/lib/auth/guards";
import { AppearanceClient } from "./appearance-client";

export const metadata = { title: "Appearance" };

export default async function AppearancePage() {
  const t = await tenantForPage({ perm: "appearance.edit" });
  return <AppearanceClient canEdit={!t.readOnlyReason} />;
}
