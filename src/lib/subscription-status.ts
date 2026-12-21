import type { SubscriptionStatus } from "./types";

export interface SubLike {
  isTrial: boolean;
  isSuspended: boolean;
  startDate: Date | string;
  expiryDate: Date | string;
  graceDays: number;
}

export interface SubState {
  status: SubscriptionStatus;
  daysLeft: number | null; // days until expiry (negative when past)
  inGrace: boolean;
  /** true when the restaurant has lost access (after grace, or suspended) */
  blocked: boolean;
}

const DAY = 864e5;

/** Pure function so it can be unit-tested and used on client and server. */
export function computeSubscriptionState(sub: SubLike | null | undefined, expiringSoonDays = 7, now = new Date()): SubState {
  if (!sub) return { status: "none", daysLeft: null, inGrace: false, blocked: false };
  const expiry = new Date(sub.expiryDate).getTime();
  const daysLeft = Math.ceil((expiry - now.getTime()) / DAY);
  if (sub.isSuspended) return { status: "suspended", daysLeft, inGrace: false, blocked: true };
  if (now.getTime() > expiry) {
    const graceEnd = expiry + Math.max(0, sub.graceDays) * DAY;
    if (now.getTime() <= graceEnd) return { status: "expiring_soon", daysLeft, inGrace: true, blocked: false };
    return { status: "expired", daysLeft, inGrace: false, blocked: true };
  }
  if (sub.isTrial) return { status: "trial", daysLeft, inGrace: false, blocked: false };
  if (daysLeft <= expiringSoonDays) return { status: "expiring_soon", daysLeft, inGrace: false, blocked: false };
  return { status: "active", daysLeft, inGrace: false, blocked: false };
}

export const SUB_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  trial: "Trial",
  active: "Active",
  expiring_soon: "Expiring Soon",
  expired: "Expired",
  suspended: "Suspended",
  none: "No plan",
};
