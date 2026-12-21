import { route } from "@/lib/api";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getAnalytics, rangeFromQuery } from "@/lib/analytics";
import { analyticsCsv } from "@/lib/analytics-report";

export const GET = route(async (req) => {
  await requireSuperAdmin();
  const a = await getAnalytics(null, rangeFromQuery(req.nextUrl.searchParams));
  return new Response(analyticsCsv(a, "SK QR Menu – platform analytics"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="platform-analytics-${a.range.from}-${a.range.to}.csv"` },
  });
});
