import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { loadRestaurantParam } from "@/lib/admin-load";

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  await requireSuperAdmin();
  const r = await loadRestaurantParam(ctx.params);
  const { auditLogs, users } = await cols();
  const logs = await auditLogs.find({ restaurantId: r._id }).sort({ createdAt: -1 }).limit(100).toArray();
  const actors = await users.find({ _id: { $in: logs.map((l) => l.actorId).filter((x): x is NonNullable<typeof x> => !!x) } }, { projection: { name: 1, email: 1 } }).toArray();
  return { items: logs.map((l) => ({ ...l, actor: actors.find((a) => l.actorId && a._id.equals(l.actorId))?.name ?? "System" })) };
});
