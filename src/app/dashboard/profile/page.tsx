import { tenantForPage } from "@/lib/auth/guards";
import { plain } from "@/lib/plain";
import { env } from "@/lib/env";
import { ProfileClient } from "./profile-client";

export const metadata = { title: "Restaurant Profile" };

export default async function ProfilePage() {
  const t = await tenantForPage();
  return <ProfileClient restaurant={plain(t.restaurant)} canEdit={t.can("profile.edit") && !t.readOnlyReason} menuUrl={`${env.appUrl}/${t.restaurant.slug}`} />;
}
