import "server-only";
import { ObjectId } from "mongodb";
import { cols } from "./db";
import { conflict, badRequest } from "./errors";
import { isValidSlug, RESERVED_SLUGS, slugify } from "./slug";
import { DEFAULT_THEME } from "./themes";
import { getSettings } from "./settings";
import type { RestaurantDoc, UserDoc } from "./types";
import { issueToken } from "./tokens";
import { sendMail } from "./mail";
import { revalidateMenu } from "./public-menu";

export async function uniqueSlug(base: string, excludeId?: ObjectId): Promise<string> {
  const { restaurants } = await cols();
  let root = slugify(base) || "restaurant";
  if (root.length < 3) root = `${root}-menu`;
  if (RESERVED_SLUGS.has(root)) root = `${root}-menu`;
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root}-${i + 1}`;
    const clash = await restaurants.findOne({
      $or: [{ slug: candidate }, { previousSlugs: candidate }],
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    });
    if (!clash) return candidate;
  }
  return `${root}-${new ObjectId().toHexString().slice(-6)}`;
}

export async function assertSlugAvailable(slug: string, excludeId?: ObjectId) {
  if (!isValidSlug(slug)) throw badRequest("Slug must be 3–60 lowercase letters, numbers or hyphens, and not a reserved word");
  const { restaurants } = await cols();
  const clash = await restaurants.findOne({ $or: [{ slug }, { previousSlugs: slug }], ...(excludeId ? { _id: { $ne: excludeId } } : {}) });
  if (clash) throw conflict("This menu link is already in use");
}

export async function createRestaurant(
  input: Partial<RestaurantDoc> & { name: string },
  opts: { planId?: ObjectId | null; trialDays?: number; isDemo?: boolean } = {},
) {
  const c = await cols();
  const settings = await getSettings();
  const now = new Date();
  const slug = input.slug ? input.slug : await uniqueSlug(input.name);
  await assertSlugAvailable(slug);
  const r: RestaurantDoc = {
    _id: new ObjectId(),
    name: input.name,
    slug,
    previousSlugs: [],
    ownerName: input.ownerName ?? "",
    mobile: input.mobile ?? "",
    whatsapp: input.whatsapp ?? "",
    email: input.email ?? "",
    address: input.address ?? "",
    city: input.city ?? "",
    state: input.state ?? "",
    pincode: input.pincode ?? "",
    mapsUrl: input.mapsUrl ?? "",
    description: input.description ?? "",
    type: input.type ?? "",
    logo: input.logo ?? null,
    cover: input.cover ?? null,
    hours: input.hours ?? { open: "09:00", close: "22:00", closedDays: [], note: "" },
    status: input.status ?? "active",
    languages: input.languages ?? ["en", "hi", "mr"],
    defaultLanguage: input.defaultLanguage ?? "en",
    expiryBehaviour: input.expiryBehaviour ?? "default",
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...(opts.isDemo ? { isDemo: true } : {}),
  };
  await c.restaurants.insertOne(r);
  await c.themes.insertOne({ _id: new ObjectId(), restaurantId: r._id, ...DEFAULT_THEME, createdAt: now, updatedAt: now });
  await c.qrCodes.insertOne({
    _id: new ObjectId(), restaurantId: r._id, type: "restaurant", label: "Main menu QR", tableCode: null, isActive: true,
    createdAt: now, updatedAt: now, deletedAt: null, ...(opts.isDemo ? { isDemo: true } : {}),
  });
  const plan = opts.planId ? await c.subscriptionPlans.findOne({ _id: opts.planId }) : null;
  const trialDays = opts.trialDays ?? plan?.trialDays ?? settings.defaultTrialDays;
  await c.subscriptions.insertOne({
    _id: new ObjectId(), restaurantId: r._id, planId: plan?._id ?? null, billingCycle: "monthly", isTrial: true, isSuspended: false,
    startDate: now, expiryDate: new Date(now.getTime() + Math.max(1, trialDays) * 864e5), graceDays: settings.defaultGraceDays,
    amount: 0, notes: "Free trial", createdAt: now, updatedAt: now, ...(opts.isDemo ? { isDemo: true } : {}),
  });
  // A visit before creation may have cached "not found" for this slug.
  await revalidateMenu(r._id).catch(() => {});
  return r;
}

/** Creates (or re-invites) a user for a restaurant and returns the invitation link. */
export async function inviteUser(opts: {
  /** Login WhatsApp number, normalized (see normalizePhone). */
  phone: string;
  /** Optional: the invitation is also emailed when SMTP is configured. */
  email?: string;
  name: string;
  role: "RESTAURANT_OWNER" | "RESTAURANT_STAFF";
  restaurantId: ObjectId;
  permissions?: UserDoc["permissions"];
  isDemo?: boolean;
}) {
  const { users, restaurants } = await cols();
  const email = (opts.email || "").toLowerCase();
  const existing = await users.findOne({ phone: opts.phone });
  if (existing && !existing.deletedAt && (!existing.restaurantId || !existing.restaurantId.equals(opts.restaurantId))) {
    throw conflict("This WhatsApp number is already registered with another account");
  }
  if (email) {
    const byEmail = await users.findOne({ email, deletedAt: null });
    if (byEmail && !(existing && byEmail._id.equals(existing._id))) throw conflict("This email is already used by another account");
  }
  const now = new Date();
  let userId: ObjectId;
  if (existing) {
    userId = existing._id;
    await users.updateOne(
      { _id: existing._id },
      { $set: { name: opts.name, role: opts.role, permissions: opts.permissions ?? [], restaurantId: opts.restaurantId, deletedAt: null, updatedAt: now, ...(email ? { email } : {}), ...(existing.status === "disabled" || existing.deletedAt ? { status: "invited" } : {}) } },
    );
  } else {
    userId = new ObjectId();
    await users.insertOne({
      _id: userId, email, name: opts.name, phone: opts.phone, passwordHash: null, role: opts.role, restaurantId: opts.restaurantId,
      permissions: opts.permissions ?? [], status: "invited", sessionVersion: 1, createdAt: now, updatedAt: now, deletedAt: null,
      ...(opts.isDemo ? { isDemo: true } : {}),
    });
  }
  const { link, expiresAt } = await issueToken(userId, "invite");
  const r = await restaurants.findOne({ _id: opts.restaurantId }, { projection: { name: 1 } });
  const emailed = email && await sendMail(
    email,
    `You're invited to manage ${r?.name ?? "your restaurant"} on SK QR Menu`,
    `Hello ${opts.name},\n\nYou have been invited to manage the digital menu of ${r?.name}.\nSet your password using this secure link (valid for 7 days):\n${link}\n\n— S K Digital – Mahi Creation`,
  );
  return { userId, link, expiresAt, emailed: !!emailed, phone: opts.phone, restaurantName: r?.name ?? "" };
}
