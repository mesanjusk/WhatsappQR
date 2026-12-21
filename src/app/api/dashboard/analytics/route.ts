import { route } from "@/lib/api";
import { requireTenant } from "@/lib/auth/guards";
import { getAnalytics, rangeFromQuery } from "@/lib/analytics";

export const GET = route(async (req) => {
  const t = await requireTenant({ perm: "analytics.view" });
  return getAnalytics(t.restaurantId, rangeFromQuery(req.nextUrl.searchParams));
});
