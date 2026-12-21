import "server-only";
import { cols } from "./db";
import type { GlobalSettingsDoc } from "./types";

export const DEFAULT_SETTINGS: GlobalSettingsDoc = {
  _id: "global",
  platformName: "SK QR Menu",
  supportPhone: "",
  supportWhatsapp: "",
  supportEmail: "",
  expiringSoonDays: 7,
  defaultGraceDays: 3,
  defaultTrialDays: 14,
  expiryBehaviour: "unavailable",
  lockEditingWhenExpired: false,
  updatedAt: new Date(0),
};

export async function getSettings(): Promise<GlobalSettingsDoc> {
  const { settings } = await cols();
  const doc = await settings.findOne({ _id: "global" });
  return { ...DEFAULT_SETTINGS, ...(doc ?? {}) };
}
