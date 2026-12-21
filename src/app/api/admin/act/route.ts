import { route } from "@/lib/api";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { setActingRestaurant } from "@/lib/auth/session";

export const DELETE = route(async () => {
  const auth = await requireSuperAdmin();
  await setActingRestaurant(auth.sessionId, null);
  return { ok: true, redirect: "/admin/restaurants" };
});
