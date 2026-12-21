import "server-only";
import type { ObjectId } from "mongodb";
import { redirect } from "next/navigation";
import { cols } from "../db";
import { forbidden, HttpError, unauthorized } from "../errors";
import { getSettings } from "../settings";
import { computeSubscriptionState, type SubState } from "../subscription-status";
import type { PlanLimits, RestaurantDoc, StaffPermission, SubscriptionDoc, UserDoc } from "../types";
import { getAuth, type AuthContext } from "./session";

export const DEFAULT_LIMITS: PlanLimits = {
  maxCategories: 100,
  maxItems: 1000,
  maxStaff: 10,
  maxTables: 100,
  brandedQr: true,
  multilingual: true,
  analytics: true,
  importExport: true,
};

export async function requireUser(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) throw unauthorized();
  return auth;
}

export async function requireSuperAdmin(): Promise<AuthContext> {
  const auth = await requireUser();
  if (auth.user.role !== "SUPER_ADMIN") throw forbidden();
  return auth;
}

export interface TenantContext {
  auth: AuthContext;
  user: UserDoc;
  restaurant: RestaurantDoc;
  restaurantId: ObjectId;
  subscription: SubscriptionDoc | null;
  subState: SubState;
  limits: PlanLimits;
  isOwner: boolean; // owner or super admin acting on the restaurant
  can: (perm: StaffPermission) => boolean;
  readOnlyReason: string | null;
}

async function buildTenant(auth: AuthContext): Promise<TenantContext> {
  const { user } = auth;
  let restaurantId: ObjectId | null = null;
  if (user.role === "SUPER_ADMIN") restaurantId = auth.actingRestaurantId;
  else restaurantId = user.restaurantId;
  if (!restaurantId) {
    throw new HttpError(user.role === "SUPER_ADMIN" ? 409 : 403, user.role === "SUPER_ADMIN"
      ? "Open a restaurant dashboard from the admin panel first"
      : "Your account is not linked to a restaurant");
  }
  const { restaurants, subscriptions, subscriptionPlans } = await cols();
  const restaurant = await restaurants.findOne({ _id: restaurantId, deletedAt: null });
  if (!restaurant) throw new HttpError(404, "Restaurant not found");
  if (restaurant.status === "archived" && user.role !== "SUPER_ADMIN") throw forbidden("This restaurant has been archived");

  const settings = await getSettings();
  const subscription = await subscriptions.findOne({ restaurantId });
  const subState = computeSubscriptionState(subscription, settings.expiringSoonDays);
  let limits = DEFAULT_LIMITS;
  if (subscription?.planId) {
    const plan = await subscriptionPlans.findOne({ _id: subscription.planId });
    if (plan) limits = { ...DEFAULT_LIMITS, ...plan.limits };
  }
  const isOwner = user.role === "SUPER_ADMIN" || user.role === "RESTAURANT_OWNER";
  const can = (perm: StaffPermission) => isOwner || user.permissions.includes(perm);

  let readOnlyReason: string | null = null;
  if (user.role !== "SUPER_ADMIN") {
    if (restaurant.status === "suspended") readOnlyReason = "This restaurant is suspended. Please contact S K Digital.";
    else if (subState.blocked && settings.lockEditingWhenExpired)
      readOnlyReason = "Your subscription has expired. Renew to continue editing your menu.";
  }
  return { auth, user, restaurant, restaurantId, subscription, subState, limits, isOwner, can, readOnlyReason };
}

/**
 * Resolves the authenticated user's restaurant (tenant) for API routes.
 * The restaurantId ALWAYS comes from the server-side session/user record,
 * never from client input.
 */
export async function requireTenant(opts: { perm?: StaffPermission; write?: boolean; ownerOnly?: boolean } = {}) {
  const auth = await requireUser();
  const t = await buildTenant(auth);
  if (opts.ownerOnly && !t.isOwner) throw forbidden("Only the restaurant owner can do this");
  if (opts.perm && !t.can(opts.perm)) throw forbidden();
  if (opts.write && t.readOnlyReason) throw forbidden(t.readOnlyReason);
  return t;
}

/** Super admin working on a specific restaurant (by id from the admin URL). */
export async function requireAdminTenant(restaurantId: ObjectId) {
  const auth = await requireSuperAdmin();
  return buildTenant({ ...auth, actingRestaurantId: restaurantId });
}

/** Page variant: redirects instead of throwing. */
export async function tenantForPage(opts: { perm?: StaffPermission; ownerOnly?: boolean } = {}) {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  if (auth.user.role === "SUPER_ADMIN" && !auth.actingRestaurantId) redirect("/admin/restaurants");
  let t: TenantContext;
  try {
    t = await buildTenant(auth);
  } catch {
    redirect(auth.user.role === "SUPER_ADMIN" ? "/admin/restaurants" : "/login?error=no-restaurant");
  }
  if ((opts.ownerOnly && !t.isOwner) || (opts.perm && !t.can(opts.perm))) redirect("/dashboard?denied=1");
  return t;
}

export async function superAdminForPage() {
  const auth = await getAuth();
  if (!auth) redirect("/login");
  if (auth.user.role !== "SUPER_ADMIN") redirect("/dashboard");
  return auth;
}

export async function assertLimit(t: TenantContext, kind: "categories" | "items" | "staff" | "tables") {
  const c = await cols();
  const filter = { restaurantId: t.restaurantId, deletedAt: null };
  let count = 0;
  let max = 0;
  if (kind === "categories") [count, max] = [await c.categories.countDocuments(filter), t.limits.maxCategories];
  if (kind === "items") [count, max] = [await c.menuItems.countDocuments(filter), t.limits.maxItems];
  if (kind === "staff")
    [count, max] = [await c.users.countDocuments({ ...filter, role: "RESTAURANT_STAFF" }), t.limits.maxStaff];
  if (kind === "tables") [count, max] = [await c.qrCodes.countDocuments({ ...filter, type: "table" }), t.limits.maxTables];
  if (count >= max) throw new HttpError(403, `Your plan allows up to ${max} ${kind}. Please upgrade your plan.`);
}
