import type { OrderingSettings } from "./ordering";
import type { ObjectId } from "mongodb";

export type Role = "SUPER_ADMIN" | "RESTAURANT_OWNER" | "RESTAURANT_STAFF";
export type FoodType = "veg" | "nonveg" | "egg";
export type LangCode = "en" | "hi" | "mr";
export type RestaurantStatus = "active" | "suspended" | "archived";
export type SubscriptionStatus = "trial" | "active" | "expiring_soon" | "expired" | "suspended" | "none";

export const STAFF_PERMISSIONS = [
  "menu.edit",
  "availability.edit",
  "categories.edit",
  "qr.manage",
  "appearance.edit",
  "analytics.view",
  "profile.edit",
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

export interface ImageRef {
  url: string;
  publicId?: string;
  provider: "cloudinary" | "mongo";
}

export interface Timestamps {
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
}

export interface UserDoc extends Timestamps {
  _id: ObjectId;
  /** Lowercase email; "" for restaurant users who only have a WhatsApp number. Super admins log in with this. */
  email: string;
  name: string;
  /** Login WhatsApp number of restaurant owners/staff, normalized digits with country code (e.g. "919876543210"); "" if none. */
  phone: string;
  /** Login number kept for the record after the user was removed. */
  deletedPhone?: string;
  passwordHash: string | null;
  role: Role;
  restaurantId: ObjectId | null;
  permissions: StaffPermission[];
  status: "active" | "invited" | "disabled";
  sessionVersion: number;
  lastLoginAt?: Date | null;
  isDemo?: boolean;
}

export interface SessionDoc {
  _id: ObjectId;
  tokenHash: string;
  userId: ObjectId;
  sessionVersion: number;
  actingRestaurantId?: ObjectId | null;
  expiresAt: Date;
  createdAt: Date;
  userAgent?: string;
}

export interface TokenDoc {
  _id: ObjectId;
  tokenHash: string;
  type: "invite" | "reset";
  userId: ObjectId;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface Translations {
  hi?: { name?: string; description?: string };
  mr?: { name?: string; description?: string };
}

export interface OpeningHours {
  open: string; // HH:mm
  close: string; // HH:mm
  closedDays: number[]; // 0=Sunday
  note?: string;
}

export interface RestaurantDoc extends Timestamps {
  _id: ObjectId;
  name: string;
  slug: string;
  previousSlugs: string[];
  ownerName: string;
  mobile: string;
  whatsapp: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  mapsUrl: string;
  description: string;
  type: string;
  logo: ImageRef | null;
  cover: ImageRef | null;
  hours: OpeningHours;
  status: RestaurantStatus;
  languages: LangCode[];
  defaultLanguage: LangCode;
  expiryBehaviour: "unavailable" | "keep_visible" | "default";
  /** WhatsApp ordering settings (missing = ordering off). */
  ordering?: Partial<OrderingSettings>;
  isDemo?: boolean;
}

export interface CategoryDoc extends Timestamps {
  _id: ObjectId;
  restaurantId: ObjectId;
  name: string;
  description: string;
  translations: Translations;
  image: ImageRef | null;
  isActive: boolean;
  sortOrder: number;
  isDemo?: boolean;
}

export interface SubcategoryDoc extends Timestamps {
  _id: ObjectId;
  restaurantId: ObjectId;
  categoryId: ObjectId;
  name: string;
  translations: Translations;
  isActive: boolean;
  sortOrder: number;
  isDemo?: boolean;
}

export interface PriceVariant {
  name: string;
  price: number;
  discountPrice?: number | null;
}

export interface MenuItemDoc extends Timestamps {
  _id: ObjectId;
  restaurantId: ObjectId;
  categoryId: ObjectId;
  subcategoryId: ObjectId | null;
  name: string;
  description: string;
  translations: Translations;
  image: ImageRef | null;
  price: number;
  discountPrice: number | null;
  variants: PriceVariant[];
  foodType: FoodType;
  dietary: string[];
  allergens: string[];
  spicyLevel: number; // 0-3
  isBestseller: boolean;
  isChefSpecial: boolean;
  isTodaySpecial: boolean;
  isAvailable: boolean;
  isActive: boolean;
  sortOrder: number;
  isDemo?: boolean;
}

export type MenuLayout = "classic" | "cards" | "minimal" | "dark" | "traditional";
export type FontStyle = "modern" | "elegant" | "friendly" | "classic";

export interface ThemeSettings {
  preset: string;
  layout: MenuLayout;
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
  fontStyle: FontStyle;
  headerStyle: "cover" | "compact" | "centered";
  showImages: boolean;
  showDescriptions: boolean;
  footerText: string;
  mode: "light" | "dark";
}

export interface ThemeDoc extends ThemeSettings, Timestamps {
  _id: ObjectId;
  restaurantId: ObjectId;
}

export interface QrCodeDoc extends Timestamps {
  _id: ObjectId;
  restaurantId: ObjectId;
  type: "restaurant" | "table";
  label: string;
  tableCode: string | null;
  isActive: boolean;
  isDemo?: boolean;
}

export interface PlanLimits {
  maxCategories: number;
  maxItems: number;
  maxStaff: number;
  maxTables: number;
  brandedQr: boolean;
  multilingual: boolean;
  analytics: boolean;
  importExport: boolean;
}

export interface SubscriptionPlanDoc extends Timestamps {
  _id: ObjectId;
  name: string;
  description: string;
  priceMonthly: number;
  priceYearly: number;
  trialDays: number;
  limits: PlanLimits;
  isActive: boolean;
}

export interface SubscriptionDoc extends Timestamps {
  _id: ObjectId;
  restaurantId: ObjectId;
  planId: ObjectId | null;
  billingCycle: "monthly" | "yearly" | "custom";
  isTrial: boolean;
  isSuspended: boolean;
  startDate: Date;
  expiryDate: Date;
  graceDays: number;
  amount: number;
  notes: string;
  isDemo?: boolean;
}

export interface PaymentDoc {
  _id: ObjectId;
  restaurantId: ObjectId;
  subscriptionId: ObjectId | null;
  amount: number;
  currency: "INR";
  method: string;
  reference: string;
  paidAt: Date;
  notes: string;
  recordedBy: ObjectId;
  createdAt: Date;
  isDemo?: boolean;
}

export interface ScanEventDoc {
  _id: ObjectId;
  restaurantId: ObjectId;
  type: "visit" | "category" | "item" | "order";
  source: "qr" | "table" | "direct";
  tableCode: string | null;
  categoryId: ObjectId | null;
  itemId: ObjectId | null;
  device: "mobile" | "tablet" | "desktop";
  visitorHash: string;
  day: string; // YYYY-MM-DD (Asia/Kolkata)
  createdAt: Date;
}

export interface AuditLogDoc {
  _id: ObjectId;
  actorId: ObjectId | null;
  actorRole: Role | "SYSTEM";
  restaurantId: ObjectId | null;
  action: string;
  entity: string;
  entityId: string | null;
  meta: Record<string, unknown>;
  ip: string | null;
  createdAt: Date;
}

export interface GlobalSettingsDoc {
  _id: "global";
  platformName: string;
  supportPhone: string;
  supportWhatsapp: string;
  supportEmail: string;
  expiringSoonDays: number;
  defaultGraceDays: number;
  defaultTrialDays: number;
  expiryBehaviour: "unavailable" | "keep_visible";
  lockEditingWhenExpired: boolean;
  updatedAt: Date;
}

export interface MediaDoc {
  _id: ObjectId;
  restaurantId: ObjectId | null;
  contentType: string;
  data: import("mongodb").Binary;
  size: number;
  createdAt: Date;
}

export interface RateLimitDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}
