import { z } from "zod";
import { body, route } from "@/lib/api";
import { oid } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { notFound } from "@/lib/errors";
import { removePhoto, renamePhoto } from "@/lib/photo-library";

type Ctx = { params: Promise<{ id: string }> };
const idOf = async (ctx: Ctx) => {
  const id = oid((await ctx.params).id);
  if (!id) throw notFound("Photo not found");
  return id;
};

export const PATCH = route<Ctx>(async (req, ctx) => {
  await requireSuperAdmin();
  const { name } = await body(req, z.object({ name: z.string().trim().min(1).max(120) }));
  await renamePhoto(await idOf(ctx), name);
  return { ok: true };
});

export const DELETE = route<Ctx>(async (_req, ctx) => {
  await requireSuperAdmin();
  await removePhoto(await idOf(ctx));
  return { ok: true };
});
