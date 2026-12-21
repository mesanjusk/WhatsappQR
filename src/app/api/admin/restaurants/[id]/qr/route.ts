import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { loadRestaurantParam } from "@/lib/admin-load";
import { qrFileResponse } from "@/lib/qr-service";

/** Super admin download of a restaurant's main QR code. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  await requireSuperAdmin();
  const r = await loadRestaurantParam(ctx.params);
  const q = await (await cols()).qrCodes.findOne({ restaurantId: r._id, type: "restaurant", deletedAt: null });
  if (!q) throw notFound("QR code not found");
  return qrFileResponse(r, q, req.nextUrl.searchParams, true);
});
