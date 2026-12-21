import { route } from "@/lib/api";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getAnalytics, rangeFromQuery } from "@/lib/analytics";
import { oid } from "@/lib/db";

export const GET = route(async (req) => {
  await requireSuperAdmin();
  const rid = req.nextUrl.searchParams.get("restaurantId");
  return getAnalytics(rid ? oid(rid) : null, rangeFromQuery(req.nextUrl.searchParams));
});
