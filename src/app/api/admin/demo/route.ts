import { route } from "@/lib/api";
import { cols } from "@/lib/db";
import { HttpError } from "@/lib/errors";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { createDemoData, removeDemoData } from "@/lib/demo";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  await requireSuperAdmin();
  const { restaurants } = await cols();
  return { count: await restaurants.countDocuments({ isDemo: true }) };
});

export const POST = route(async () => {
  const { user } = await requireSuperAdmin();
  try {
    const created = await createDemoData();
    await audit(user, "demo.create", { meta: { restaurants: created.map((c) => c.slug) } });
    return { created };
  } catch (e) {
    throw new HttpError(409, (e as Error).message);
  }
});

export const DELETE = route(async () => {
  const { user } = await requireSuperAdmin();
  const res = await removeDemoData();
  await audit(user, "demo.remove", { meta: res });
  return res;
});
