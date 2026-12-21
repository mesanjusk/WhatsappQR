import { route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { setActingRestaurant } from "@/lib/auth/session";
import { audit } from "@/lib/audit";

/** Lets the super admin open a restaurant's dashboard (audited). */
export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireSuperAdmin();
  const id = oid((await ctx.params).id);
  const { restaurants } = await cols();
  const r = id ? await restaurants.findOne({ _id: id, deletedAt: null }) : null;
  if (!r) throw notFound("Restaurant not found");
  await setActingRestaurant(auth.sessionId, r._id);
  await audit(auth.user, "admin.open_restaurant_dashboard", { restaurantId: r._id });
  return { ok: true, redirect: "/dashboard" };
});
