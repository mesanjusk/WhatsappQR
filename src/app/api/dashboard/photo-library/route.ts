import { route } from "@/lib/api";
import { requireTenant } from "@/lib/auth/guards";
import { searchLibrary } from "@/lib/photo-library";

/** The shared S K Digital photo library, for choosing a dish or category photo. */
export const GET = route(async (req) => {
  await requireTenant();
  const sp = req.nextUrl.searchParams;
  return searchLibrary(sp.get("q") ?? "", Math.max(1, Number(sp.get("page")) || 1), 48);
});
