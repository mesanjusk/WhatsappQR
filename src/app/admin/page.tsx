import Link from "next/link";
import { AlertTriangle, CheckCircle2, CircleDollarSign, Clock, PauseCircle, QrCode, Store, UtensilsCrossed, XCircle } from "lucide-react";
import { getPlatformStats } from "@/lib/admin-stats";
import { formatDate, formatINR } from "@/lib/format";
import { PageHeader, StatCard, Badge, EmptyState } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { AnalyticsView } from "@/components/shared/analytics-view";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const s = await getPlatformStats();
  return (
    <>
      <PageHeader title="Platform overview" description="All restaurants on SK QR Menu" actions={<Link href="/admin/restaurants?new=1" className={buttonVariants()}>Add restaurant</Link>} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        <StatCard label="Total restaurants" value={s.restaurants.total} icon={<Store />} hint={`${s.restaurants.archived} archived`} />
        <StatCard label="Active restaurants" value={s.restaurants.active} icon={<CheckCircle2 />} tone="success" />
        <StatCard label="Inactive (suspended)" value={s.restaurants.inactive} icon={<PauseCircle />} tone="warning" />
        <StatCard label="Total menu items" value={s.menuItems} icon={<UtensilsCrossed />} />
        <StatCard label="Total QR scans" value={s.totalScans} icon={<QrCode />} />
        <StatCard label="Active subscriptions" value={s.subscriptions.active} icon={<CheckCircle2 />} tone="success" hint={`${s.subscriptions.trial} on trial`} />
        <StatCard label="Expired subscriptions" value={s.subscriptions.expired} icon={<XCircle />} tone="danger" hint={`${s.subscriptions.suspended} suspended`} />
        <StatCard label="Upcoming renewals" value={s.upcomingRenewals.length} icon={<Clock />} tone="warning" />
        <StatCard label="Revenue recorded" value={formatINR(s.revenue)} icon={<CircleDollarSign />} tone="success" hint="Manual payments" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><AlertTriangle className="size-4 text-amber-500" /> Upcoming renewals</CardTitle></CardHeader>
          <CardContent>
            {s.upcomingRenewals.length === 0 ? (
              <p className="text-sm text-muted-foreground">No subscriptions are expiring soon.</p>
            ) : (
              <ul className="divide-y">
                {s.upcomingRenewals.slice(0, 8).map((r) => (
                  <li key={String(r.restaurantId)} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/admin/restaurants/${r.restaurantId}`} className="font-medium hover:underline">{r.name}</Link>
                    <span className="flex items-center gap-2">{formatDate(r.expiryDate)}<Badge tone={(r.daysLeft ?? 0) < 0 ? "danger" : "warning"}>{(r.daysLeft ?? 0) < 0 ? "In grace" : `${r.daysLeft} days`}</Badge></span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recently added</CardTitle></CardHeader>
          <CardContent>
            {s.recent.length === 0 ? (
              <EmptyState title="No restaurants yet" description="Add your first restaurant to get started." action={<Link href="/admin/restaurants?new=1" className={buttonVariants({ size: "sm" })}>Add restaurant</Link>} />
            ) : (
              <ul className="divide-y">
                {s.recent.map((r) => (
                  <li key={String(r._id)} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/admin/restaurants/${r._id}`} className="font-medium hover:underline">{r.name}</Link>
                    <span className="text-muted-foreground">{r.city || "—"} · {formatDate(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Platform visits</h2>
      <AnalyticsView endpoint="/api/admin/analytics" exportEndpoint="/api/admin/analytics/export" />
    </>
  );
}
