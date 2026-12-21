import { tenantForPage } from "@/lib/auth/guards";
import { QrClient } from "./qr-client";

export const metadata = { title: "QR Codes" };

export default async function QrPage() {
  const t = await tenantForPage();
  return <QrClient canManage={t.can("qr.manage") && !t.readOnlyReason} maxTables={t.limits.maxTables} />;
}
