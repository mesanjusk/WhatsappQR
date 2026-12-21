import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { assertLimit, requireTenant } from "@/lib/auth/guards";
import { staffSchema } from "@/lib/validators";
import { inviteUser } from "@/lib/restaurants";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  const t = await requireTenant({ ownerOnly: true });
  const users = await (await cols()).users
    .find({ restaurantId: t.restaurantId, deletedAt: null }, { projection: { passwordHash: 0, sessionVersion: 0 } })
    .sort({ role: 1, createdAt: 1 })
    .toArray();
  return { items: users };
});

export const POST = route(async (req) => {
  const t = await requireTenant({ ownerOnly: true, write: true });
  const data = await body(req, staffSchema);
  await assertLimit(t, "staff");
  const res = await inviteUser({ ...data, role: "RESTAURANT_STAFF", restaurantId: t.restaurantId });
  await audit(t.user, "staff.invite", { restaurantId: t.restaurantId, entityId: res.userId, meta: { phone: data.phone, permissions: data.permissions } });
  return { ok: true, link: res.link, emailed: res.emailed, expiresAt: res.expiresAt, phone: res.phone };
});
