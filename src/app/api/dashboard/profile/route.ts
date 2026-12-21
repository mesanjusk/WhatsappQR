import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { restaurantProfileSchema } from "@/lib/validators";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  const t = await requireTenant();
  return { restaurant: t.restaurant };
});

/** Owners edit their profile. The permanent menu slug can only be changed by S K Digital (super admin). */
export const PUT = route(async (req) => {
  const t = await requireTenant({ perm: "profile.edit", write: true });
  const data = await body(req, restaurantProfileSchema);
  await (await cols()).restaurants.updateOne({ _id: t.restaurantId }, { $set: { ...data, updatedAt: new Date() } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "restaurant.profile_update", { restaurantId: t.restaurantId, meta: { fields: Object.keys(data) } });
  return { ok: true };
});
