import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { reorderSchema } from "@/lib/validators";
import { reorder } from "@/lib/tenant-helpers";
import { revalidateMenu } from "@/lib/public-menu";

export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "menu.edit", write: true });
  const { ids } = await body(req, reorderSchema);
  await reorder((await cols()).menuItems, ids, t.restaurantId);
  await revalidateMenu(t.restaurantId);
  return { ok: true };
});
