import { route } from "@/lib/api";
import { requireSuperAdmin } from "@/lib/auth/guards";
import { getPlatformStats } from "@/lib/admin-stats";

export const GET = route(async () => {
  await requireSuperAdmin();
  return getPlatformStats();
});
