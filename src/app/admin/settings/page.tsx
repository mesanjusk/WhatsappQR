import { getSettings } from "@/lib/settings";
import { plain } from "@/lib/plain";
import { SettingsClient } from "./settings-client";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const s = await getSettings();
  return <SettingsClient initial={plain(s)} />;
}
