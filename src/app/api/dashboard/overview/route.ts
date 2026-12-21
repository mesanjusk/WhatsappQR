import { route } from "@/lib/api";
import { requireTenant } from "@/lib/auth/guards";
import { getOverview } from "@/lib/overview";

export const GET = route(async () => {
  const t = await requireTenant();
  return getOverview(t.restaurantId);
});
