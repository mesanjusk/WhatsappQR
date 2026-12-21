import "server-only";
import { oid } from "../db";
import { forbidden, notFound } from "../errors";
import { requireAdminTenant, requireTenant } from "../auth/guards";
import { importRoutes, type Resolve } from "./routes";

/** Restaurant dashboard: the restaurant always comes from the signed-in user's session. */
const dashboard: Resolve = async (_ctx, need) => {
  if (need === "owner") return requireTenant({ ownerOnly: true });
  if (need === "import") return requireTenant({ perm: "menu.edit", write: true });
  return requireTenant();
};

/** Super admin: the restaurant comes from the URL, and only a super admin may use these routes. */
const admin: Resolve = async (ctx, need) => {
  const id = oid((await ctx.params).id);
  if (!id) throw notFound("Restaurant not found");
  const t = await requireAdminTenant(id);
  if (need === "import" && t.restaurant.status === "archived") throw forbidden("Restore this restaurant before importing");
  return t;
};

export const dashboardImport = importRoutes(dashboard);
export const adminImport = importRoutes(admin);
