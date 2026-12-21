import { tenantForPage } from "@/lib/auth/guards";
import { cols } from "@/lib/db";
import { formatDate, formatINR } from "@/lib/format";
import { SUB_STATUS_LABEL } from "@/lib/subscription-status";
import { getSettings } from "@/lib/settings";
import { Badge, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata = { title: "Subscription" };
export const dynamic = "force-dynamic";

export default async function SubscriptionPage() {
  const t = await tenantForPage();
  const c = await cols();
  const plan = t.subscription?.planId ? await c.subscriptionPlans.findOne({ _id: t.subscription.planId }) : null;
  const payments = t.isOwner ? await c.payments.find({ restaurantId: t.restaurantId }).sort({ paidAt: -1 }).limit(50).toArray() : [];
  const settings = await getSettings();
  const s = t.subState;
  const L = t.limits;
  return (
    <>
      <PageHeader title="Subscription" description="Your SK QR Menu plan" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{plan?.name ?? (t.subscription?.isTrial ? "Free trial" : "Standard")}</CardTitle>
            <Badge tone={s.blocked ? "danger" : s.status === "expiring_soon" ? "warning" : "success"} className="text-sm">{SUB_STATUS_LABEL[s.status]}</Badge>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
            <div><p className="text-muted-foreground">Started</p><p className="font-semibold">{formatDate(t.subscription?.startDate)}</p></div>
            <div><p className="text-muted-foreground">Valid until</p><p className="font-semibold">{formatDate(t.subscription?.expiryDate)}</p></div>
            <div><p className="text-muted-foreground">Days left</p><p className="font-semibold">{s.daysLeft == null ? "—" : s.daysLeft >= 0 ? s.daysLeft : `Expired ${-s.daysLeft} days ago`}</p></div>
            {s.inGrace && <p className="text-amber-700 sm:col-span-3">You are in the grace period. Renew soon to avoid interruption.</p>}
            <p className="text-muted-foreground sm:col-span-3">To renew or upgrade, contact S K Digital{settings.supportWhatsapp ? ` on WhatsApp ${settings.supportWhatsapp}` : ""}{settings.supportPhone ? ` or call ${settings.supportPhone}` : ""}. Your menu data is never deleted when a subscription expires.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Plan limits</CardTitle></CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            <p>Menu items: {L.maxItems}</p><p>Categories: {L.maxCategories}</p><p>Table QR codes: {L.maxTables}</p><p>Staff users: {L.maxStaff}</p>
            <p>Branded QR: {L.brandedQr ? "Yes" : "No"} · Multilingual: {L.multilingual ? "Yes" : "No"}</p>
            <p>Analytics: {L.analytics ? "Yes" : "No"} · Excel import: {L.importExport ? "Yes" : "No"}</p>
          </CardContent>
        </Card>
        {t.isOwner && (
          <Card className="lg:col-span-3">
            <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
            <CardContent>
              {payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments recorded.</p> : (
                <Table><thead><tr><Th>Date</Th><Th>Amount</Th><Th>Method</Th><Th>Reference</Th></tr></thead>
                  <tbody>{payments.map((p) => <tr key={String(p._id)}><Td>{formatDate(p.paidAt)}</Td><Td className="font-semibold">{formatINR(p.amount)}</Td><Td>{p.method}</Td><Td>{p.reference || "—"}</Td></tr>)}</tbody>
                </Table>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
