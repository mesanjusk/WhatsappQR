import { route } from "@/lib/api";
import { requireTenant } from "@/lib/auth/guards";
import { buildWorkbook, TEMPLATE_SAMPLE } from "@/lib/excel";

export const GET = route(async () => {
  await requireTenant();
  const buf = await buildWorkbook(TEMPLATE_SAMPLE);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="sk-qr-menu-import-template.xlsx"',
    },
  });
});
