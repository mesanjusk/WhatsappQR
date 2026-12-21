import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { badRequest } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { orderingSchema } from "@/lib/validators";
import { orderingOrDefault, waDigits } from "@/lib/ordering";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  const t = await requireTenant();
  return { ordering: orderingOrDefault(t.restaurant.ordering), restaurantWhatsapp: t.restaurant.whatsapp };
});

/** The owner (or staff allowed to edit the profile) switches WhatsApp ordering on or off. */
export const PUT = route(async (req) => {
  const t = await requireTenant({ perm: "profile.edit", write: true });
  const data = await body(req, orderingSchema);
  const number = data.whatsappNumber || t.restaurant.whatsapp;
  if (data.whatsappEnabled && waDigits(number).length < 10) {
    throw badRequest("Add a WhatsApp number (here or in the restaurant profile) before turning on WhatsApp ordering");
  }
  await (await cols()).restaurants.updateOne({ _id: t.restaurantId }, { $set: { ordering: data, updatedAt: new Date() } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "ordering.update", { restaurantId: t.restaurantId, meta: { whatsappEnabled: data.whatsappEnabled } });
  return { ok: true, ordering: data };
});
