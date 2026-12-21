import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { findOwned } from "@/lib/tenant-helpers";
import { qrFileResponse } from "@/lib/qr-service";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const t = await requireTenant();
  const q = await findOwned((await cols()).qrCodes, (await ctx.params).id, t.restaurantId, "QR code");
  return qrFileResponse(t.restaurant, q, req.nextUrl.searchParams, t.limits.brandedQr);
});
