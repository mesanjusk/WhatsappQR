import { route } from "@/lib/api";
import { forbidden } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { commitImport, readImportFile } from "@/lib/import-service";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

/** Re-validates the uploaded file server-side (the client preview is never trusted). */
export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "menu.edit", write: true });
  if (!t.limits.importExport) throw forbidden("Excel import is not included in your plan");
  const { rows, mode } = await readImportFile(req);
  const result = await commitImport(t, rows, mode);
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "menu.import", { restaurantId: t.restaurantId, meta: { ...result.summary, mode } });
  return result;
});
