import { z } from "zod";
import { route } from "@/lib/api";
import { oid } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { HttpError } from "@/lib/errors";
import { rateLimit } from "@/lib/ratelimit";
import { MAX_UPLOAD_BYTES } from "@/lib/storage";
import { addFromRestaurant, addUploadedPhoto, searchLibrary } from "@/lib/photo-library";
import { audit } from "@/lib/audit";

/** Lists the shared photo library. */
export const GET = route(async (req) => {
  await requireSuperAdmin();
  const sp = req.nextUrl.searchParams;
  return searchLibrary(sp.get("q") ?? "", Math.max(1, Number(sp.get("page")) || 1), 60);
});

const fromRestaurant = z.object({ action: z.literal("fromRestaurant"), restaurantId: z.string(), replace: z.boolean().optional().default(false) });

/** Adds photos: multipart { file } (named after the dish), or JSON { action: "fromRestaurant", restaurantId }. */
export const POST = route(async (req) => {
  const { user } = await requireSuperAdmin();
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    await rateLimit(`library-upload:${user._id.toHexString()}`, 3000, 3600);
    const len = Number(req.headers.get("content-length") || 0);
    if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "Each photo must be 5 MB or smaller");
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "No photo uploaded");
    const name = String(form?.get("name") || file.name);
    return addUploadedPhoto(name, Buffer.from(await file.arrayBuffer()), user._id);
  }
  const input = fromRestaurant.parse(await req.json().catch(() => null));
  const rid = oid(input.restaurantId);
  if (!rid) throw new HttpError(404, "Restaurant not found");
  const res = await addFromRestaurant(rid, user._id, input.replace);
  await audit(user, "library.addFromRestaurant", { restaurantId: rid, meta: res });
  return res;
});

export const maxDuration = 60;
