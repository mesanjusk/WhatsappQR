import { route } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import { requireTenant, requireUser } from "@/lib/auth/guards";
import { rateLimit } from "@/lib/ratelimit";
import { MAX_UPLOAD_BYTES, storeImage, type UploadKind } from "@/lib/storage";
import { audit } from "@/lib/audit";

export const POST = route(async (req) => {
  const auth = await requireUser();
  await rateLimit(`upload:${auth.user._id}`, 60, 10 * 60);
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw badRequest("Image must be 5 MB or smaller");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const kind = String(form?.get("kind") || "item") as UploadKind;
  if (!["logo", "cover", "category", "item"].includes(kind)) throw badRequest("Invalid upload type");
  if (!(file instanceof File)) throw badRequest("No file uploaded");
  // Super admins may upload while creating a restaurant (no tenant yet).
  let restaurantId = null;
  if (auth.user.role !== "SUPER_ADMIN" || auth.actingRestaurantId) {
    const t = await requireTenant({ write: true });
    restaurantId = t.restaurantId;
  }
  const ref = await storeImage(Buffer.from(await file.arrayBuffer()), kind, restaurantId);
  await audit(auth.user, "media.upload", { restaurantId, meta: { kind, provider: ref.provider } });
  return { image: ref };
});
