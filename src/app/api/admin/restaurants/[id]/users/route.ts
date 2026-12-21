import { z } from "zod";
import { body, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { inviteUser } from "@/lib/restaurants";
import { email, loginPhone } from "@/lib/validators";
import { STAFF_PERMISSIONS } from "@/lib/types";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

export const POST = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const id = oid((await ctx.params).id);
  const { restaurants } = await cols();
  const r = id ? await restaurants.findOne({ _id: id, deletedAt: null }) : null;
  if (!r) throw notFound("Restaurant not found");
  const data = await body(
    req,
    z.object({
      phone: loginPhone,
      email: z.union([email, z.literal("")]).optional().default(""),
      name: z.string().trim().min(2).max(100),
      role: z.enum(["RESTAURANT_OWNER", "RESTAURANT_STAFF"]),
      permissions: z.array(z.enum(STAFF_PERMISSIONS)).optional(),
    }),
  );
  const res = await inviteUser({ ...data, restaurantId: r._id });
  await audit(user, "user.invite", { restaurantId: r._id, entityId: res.userId, meta: { phone: data.phone, role: data.role } });
  return { ok: true, link: res.link, emailed: res.emailed, expiresAt: res.expiresAt, phone: res.phone };
});
