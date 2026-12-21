import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getSettings } from "@/lib/settings";
import { settingsSchema } from "@/lib/validators";
import { audit } from "@/lib/audit";
import { revalidateTag } from "next/cache";
import { ALL_MENUS_TAG } from "@/lib/public-menu";

export const GET = route(async () => {
  await requireSuperAdmin();
  return getSettings();
});

export const PUT = route(async (req) => {
  const { user } = await requireSuperAdmin();
  const data = await body(req, settingsSchema);
  const { settings } = await cols();
  await settings.updateOne({ _id: "global" }, { $set: { ...data, updatedAt: new Date() } }, { upsert: true });
  await audit(user, "settings.update", { meta: data });
  revalidateTag(ALL_MENUS_TAG, { expire: 0 });
  return { ok: true };
});
