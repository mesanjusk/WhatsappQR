import { tenantForPage } from "@/lib/auth/guards";
import { StaffClient } from "./staff-client";

export const metadata = { title: "Staff Management" };

export default async function StaffPage() {
  const t = await tenantForPage({ ownerOnly: true });
  return <StaffClient canEdit={!t.readOnlyReason} maxStaff={t.limits.maxStaff} />;
}
