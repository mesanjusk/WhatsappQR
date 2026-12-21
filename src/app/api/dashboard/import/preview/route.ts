import { route } from "@/lib/api";
import { forbidden } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { planImport, readImportFile } from "@/lib/import-service";

export const POST = route(async (req) => {
  const t = await requireTenant({ perm: "menu.edit", write: true });
  if (!t.limits.importExport) throw forbidden("Excel import is not included in your plan");
  const { rows, mode } = await readImportFile(req);
  const { plan, summary, limitExceeded } = await planImport(t, rows, mode);
  return { summary, limitExceeded, rows: plan.map(({ data: _d, existingId: _e, ...p }) => (void _d, void _e, p)) };
});
