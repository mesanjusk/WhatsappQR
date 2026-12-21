import { ObjectId } from "mongodb";
import { body, route } from "@/lib/api";
import { cols } from "@/lib/db";
import { requireTenant } from "@/lib/auth/guards";
import { themeSchema } from "@/lib/validators";
import { themeOrDefault, THEME_PRESETS } from "@/lib/themes";
import { revalidateMenu } from "@/lib/public-menu";
import { audit } from "@/lib/audit";

export const GET = route(async () => {
  const t = await requireTenant();
  const theme = await (await cols()).themes.findOne({ restaurantId: t.restaurantId });
  return { theme: themeOrDefault(theme), presets: THEME_PRESETS };
});

export const PUT = route(async (req) => {
  const t = await requireTenant({ perm: "appearance.edit", write: true });
  const data = await body(req, themeSchema);
  const now = new Date();
  await (await cols()).themes.updateOne(
    { restaurantId: t.restaurantId },
    { $set: { ...data, updatedAt: now }, $setOnInsert: { _id: new ObjectId(), restaurantId: t.restaurantId, createdAt: now } },
    { upsert: true },
  );
  await revalidateMenu(t.restaurantId);
  await audit(t.user, "theme.update", { restaurantId: t.restaurantId, meta: { preset: data.preset, layout: data.layout } });
  return { ok: true };
});
