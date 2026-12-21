import { z } from "zod";
import type { NextRequest } from "next/server";
import { body, patchBody, route } from "@/lib/api";
import { cols, oid } from "@/lib/db";
import { badRequest, notFound } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { adminRestaurantSchema } from "@/lib/validators";
import { assertSlugAvailable } from "@/lib/restaurants";
import { revalidateMenu } from "@/lib/public-menu";
import { revokeUserSessions } from "@/lib/auth/session";
import { audit } from "@/lib/audit";

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const id = oid((await ctx.params).id);
  if (!id) throw notFound("Restaurant not found");
  const { restaurants } = await cols();
  const r = await restaurants.findOne({ _id: id, deletedAt: null });
  if (!r) throw notFound("Restaurant not found");
  return r;
}

export const GET = route<Ctx>(async (_req: NextRequest, ctx) => {
  await requireSuperAdmin();
  const r = await load(ctx);
  const c = await cols();
  const [users, categories, items, qr, scans] = await Promise.all([
    c.users.find({ restaurantId: r._id, deletedAt: null }, { projection: { passwordHash: 0 } }).toArray(),
    c.categories.countDocuments({ restaurantId: r._id, deletedAt: null }),
    c.menuItems.countDocuments({ restaurantId: r._id, deletedAt: null }),
    c.qrCodes.countDocuments({ restaurantId: r._id, deletedAt: null }),
    c.scanAnalytics.countDocuments({ restaurantId: r._id, type: "visit" }),
  ]);
  return { restaurant: r, users, counts: { categories, items, qr, scans } };
});

export const PATCH = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const r = await load(ctx);
  const data = await patchBody(req, adminRestaurantSchema.partial());
  const { ownerEmail: _o, planId: _p, trialDays: _t, slug, ...rest } = data;
  void _o; void _p; void _t;
  const update: Record<string, unknown> = { ...rest, updatedAt: new Date() };
  if (slug && slug !== r.slug) {
    await assertSlugAvailable(slug, r._id);
    update.slug = slug;
    // Preserve the old printed QR link with a permanent redirect.
    update.previousSlugs = [...new Set([...(r.previousSlugs || []), r.slug])].filter((s) => s !== slug);
  }
  const { restaurants } = await cols();
  await restaurants.updateOne({ _id: r._id }, { $set: update });
  await revalidateMenu(r._id);
  await audit(user, "restaurant.update", { restaurantId: r._id, entityId: r._id, meta: { fields: Object.keys(rest), slugChanged: !!update.slug } });
  return { ok: true };
});

/** Permanent deletion – requires typing the exact slug as confirmation. */
export const DELETE = route<Ctx>(async (req, ctx) => {
  const { user } = await requireSuperAdmin();
  const r = await load(ctx);
  const { confirm } = await body(req, z.object({ confirm: z.string() }));
  if (confirm !== r.slug) throw badRequest(`Type the restaurant's menu slug "${r.slug}" to confirm permanent deletion`);
  const c = await cols();
  await revalidateMenu(r._id).catch(() => {}); // before the record disappears (needs its slugs)
  const users = await c.users.find({ restaurantId: r._id }).toArray();
  for (const u of users) await revokeUserSessions(u._id);
  const f = { restaurantId: r._id };
  await Promise.all([
    c.categories.deleteMany(f), c.subcategories.deleteMany(f), c.menuItems.deleteMany(f), c.themes.deleteMany(f), c.qrCodes.deleteMany(f),
    c.subscriptions.deleteMany(f), c.scanAnalytics.deleteMany(f), c.media.deleteMany(f), c.users.deleteMany(f),
  ]);
  await c.restaurants.deleteOne({ _id: r._id });
  await audit(user, "restaurant.delete_permanent", { entityId: r._id, meta: { name: r.name, slug: r.slug } });
  return { ok: true };
});
