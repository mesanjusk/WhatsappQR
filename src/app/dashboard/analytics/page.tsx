import { tenantForPage } from "@/lib/auth/guards";
import { PageHeader, EmptyState } from "@/components/ui/misc";
import { AnalyticsView } from "@/components/shared/analytics-view";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const t = await tenantForPage({ perm: "analytics.view" });
  return (
    <>
      <PageHeader title="Analytics" description="How customers use your menu. Your own previews and known bots are not counted. No personal customer data is stored." />
      {t.limits.analytics ? <AnalyticsView endpoint="/api/dashboard/analytics" exportEndpoint="/api/dashboard/analytics/export" /> : <EmptyState title="Analytics is not included in your plan" description="Contact S K Digital to upgrade." />}
    </>
  );
}
