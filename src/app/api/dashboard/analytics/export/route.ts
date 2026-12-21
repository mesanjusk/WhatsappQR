import { route } from "@/lib/api";
import { requireTenant } from "@/lib/auth/guards";
import { getAnalytics, rangeFromQuery } from "@/lib/analytics";
import { analyticsCsv } from "@/lib/analytics-report";

export const GET = route(async (req) => {
  const t = await requireTenant({ perm: "analytics.view" });
  const a = await getAnalytics(t.restaurantId, rangeFromQuery(req.nextUrl.searchParams));
  return new Response(analyticsCsv(a, `${t.restaurant.name} – menu analytics`), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="analytics-${t.restaurant.slug}-${a.range.from}-${a.range.to}.csv"` },
  });
});
