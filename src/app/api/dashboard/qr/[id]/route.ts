import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { badRequest } from "@/lib/errors";
import { requireTenant } from "@/lib/auth/guards";
import { findOwned } from "@/lib/tenant-helpers";
import { audit } from "@/lib/audit";
import { revalidateMenu } from "@/lib/public-menu";

type Ctx = { params: Promise<{ id: string }> };

/** Only the display label can change; the encoded table code stays permanent. */
export const PATCH = route<Ctx>(async (req, ctx) => {
  const t = await requireTenant({ perm: "qr.manage", write: true });
  const { qrCodes } = await cols();
  const q = await findOwned(qrCodes, (await ctx.params).id, t.restaurantId, "QR code");
  const data = await body(req, z.object({ label: z.string().trim().min(1).max(40).optional(), isActive: z.boolean().optional() }));
  await qrCodes.updateOne({ _id: q._id, restaurantId: t.restaurantId }, { $set: { ...data, updatedAt: new Date() } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "qr.update", { restaurantId: t.restaurantId, entityId: q._id, meta: data });
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  const t = await requireTenant({ perm: "qr.manage", write: true });
  const { qrCodes } = await cols();
  const q = await findOwned(qrCodes, (await ctx.params).id, t.restaurantId, "QR code");
  if (q.type === "restaurant") throw badRequest("The main restaurant QR code cannot be deleted");
  await qrCodes.updateOne({ _id: q._id, restaurantId: t.restaurantId }, { $set: { deletedAt: new Date() } });
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "qr.delete", { restaurantId: t.restaurantId, entityId: q._id, meta: { label: q.label } });
  return { ok: true };
});
