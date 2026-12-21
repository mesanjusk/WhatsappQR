import Link from "next/link";
import { CheckCircle2, CircleSlash, Eye, FolderTree, Layers, QrCode, Star, UtensilsCrossed, CalendarClock } from "lucide-react";
import { tenantForPage } from "@/lib/auth/guards";
import { getOverview } from "@/lib/overview";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { SUB_STATUS_LABEL } from "@/lib/subscription-status";
import { PageHeader, StatCard } from "@/components/ui/misc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { CopyLink } from "@/components/ui/copy-link";

export const metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

export default async function DashboardHome({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const t = await tenantForPage();
  const o = await getOverview(t.restaurantId);
  const { denied } = await searchParams;
  const url = `${env.appUrl}/${t.restaurant.slug}`;
  const sub = t.subState;
  return (
    <>
      {denied && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">You don&apos;t have permission to open that page. Ask the restaurant owner for access.</p>}
      <PageHeader title={`Welcome, ${t.user.name.split(" ")[0]}`} description={t.restaurant.name} actions={<><Link href="/dashboard/menu?new=1" className={buttonVariants({ size: "lg" })}>Add dish</Link><a href={`/${t.restaurant.slug}`} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "lg" })}>View live menu</a></>} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Categories" value={o.categories} icon={<FolderTree />} />
        <StatCard label="Subcategories" value={o.subcategories} icon={<Layers />} />
        <StatCard label="Total dishes" value={o.dishes} icon={<UtensilsCrossed />} hint={o.hidden ? `${o.hidden} hidden` : undefined} />
        <StatCard label="Available dishes" value={o.available} icon={<CheckCircle2 />} tone="success" />
        <StatCard label="Sold out" value={o.soldOut} icon={<CircleSlash />} tone="danger" />
        <StatCard label="Today's specials" value={o.specials} icon={<Star />} tone="warning" />
        <StatCard label="QR scans" value={o.scans} icon={<Eye />} hint={`${o.scans7} in the last 7 days`} />
        <StatCard label="Subscription" value={SUB_STATUS_LABEL[sub.status]} icon={<CalendarClock />} tone={sub.blocked ? "danger" : sub.status === "expiring_soon" ? "warning" : "success"} hint={t.subscription ? `Valid until ${formatDate(t.subscription.expiryDate)}` : undefined} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Your permanent menu link</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <CopyLink value={url} />
            <p className="text-sm text-muted-foreground">This link is inside your QR code. Change prices, dishes and photos anytime — customers always see the latest menu without reprinting.</p>
            <div className="grid gap-2 sm:flex sm:flex-wrap">
              <Link href="/dashboard/qr" className={buttonVariants({ variant: "outline" })}><QrCode /> Download QR codes</Link>
              <Link href="/dashboard/specials" className={buttonVariants({ variant: "outline" })}><Star /> Set today&apos;s specials</Link>
              <Link href="/dashboard/menu?status=soldout" className={buttonVariants({ variant: "outline" })}>Manage sold-out dishes</Link>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>QR code</CardTitle></CardHeader>
          <CardContent className="flex justify-center">
            <QrPreview />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

async function QrPreview() {
  const t = await tenantForPage();
  const { cols } = await import("@/lib/db");
  const q = await (await cols()).qrCodes.findOne({ restaurantId: t.restaurantId, type: "restaurant", deletedAt: null });
  if (!q) return <Link href="/dashboard/qr" className={buttonVariants()}>Create QR code</Link>;
  return <img src={`/api/dashboard/qr/${q._id}/download?format=svg&style=branded&size=qr&inline=1`} alt="Menu QR code" className="size-44 rounded-lg border bg-white p-2" />;
}
