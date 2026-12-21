import { cols } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { AnalyticsView } from "@/components/shared/analytics-view";

export const metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  const rests = await (await cols()).restaurants.find({ deletedAt: null }, { projection: { name: 1 } }).sort({ name: 1 }).toArray();
  return (
    <>
      <PageHeader title="Platform analytics" description="QR scans and menu engagement across all restaurants. Known bots and logged-in preview traffic are excluded." />
      <AnalyticsView endpoint="/api/admin/analytics" exportEndpoint="/api/admin/analytics/export" restaurants={rests.map((r) => ({ id: r._id.toHexString(), name: r.name }))} />
    </>
  );
}
