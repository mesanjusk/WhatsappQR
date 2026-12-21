import { route } from "@/lib/api";
import { requireTenant } from "@/lib/auth/guards";
import { loadMenuData } from "@/lib/public-menu";

/** Menu data for live preview inside the dashboard (never counted in analytics). */
export const GET = route(async () => {
  const t = await requireTenant();
  return { menu: await loadMenuData(t.restaurantId) };
});
