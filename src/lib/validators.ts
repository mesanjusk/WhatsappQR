import { z } from "zod";
import { STAFF_PERMISSIONS } from "./types";
import { normalizePhone } from "./phone";

const str = (max: number) => z.string().trim().max(max);
const optStr = (max: number) => z.string().trim().max(max).optional().default("");
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const price = z.coerce
  .number({ message: "Price must be a number" })
  .min(0, "Price cannot be negative")
  .max(1_000_000, "Price is too large")
  .transform((n) => Math.round(n * 100) / 100);
const phone = z
  .string()
  .trim()
  .max(20)
  .regex(/^[+\d\s-]*$/, "Phone number may contain digits, spaces, + and - only")
  .optional()
  .default("");
export const orderingSchema = z
  .object({
    whatsappEnabled: z.boolean(),
    dineIn: z.boolean(),
    takeaway: z.boolean(),
    delivery: z.boolean(),
    whatsappNumber: phone,
    minOrderAmount: price.default(0),
    deliveryCharge: price.default(0),
    note: optStr(200),
    acceptWhenClosed: z.boolean().default(false),
  })
  .refine((o) => !o.whatsappEnabled || o.dineIn || o.takeaway || o.delivery, { path: ["dineIn"], message: "Choose at least one order type" });

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour) format");

export const imageRef = z
  .object({
    url: z.string().max(500).refine((u) => u.startsWith("https://res.cloudinary.com/") || u.startsWith("/api/media/"), "Invalid image URL"),
    publicId: z.string().max(300).optional(),
    provider: z.enum(["cloudinary", "mongo"]),
  })
  .nullable()
  .optional()
  .default(null);

export const password = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128)
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Password must contain letters and numbers");

export const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")).pipe(z.string().max(200));

/** WhatsApp number used as a login ID, normalized to digits with country code. */
export const loginPhone = z
  .string()
  .trim()
  .max(25)
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit WhatsApp number" });
      return z.NEVER;
    }
    return n;
  });

/** Restaurant users sign in with their WhatsApp number; super admins with their email. */
export const loginSchema = z
  .object({ login: z.string().trim().max(200).optional(), email: z.string().trim().max(200).optional(), password: z.string().min(1).max(128) })
  .transform((v) => ({ login: (v.login || v.email || "").toLowerCase(), password: v.password }))
  .refine((v) => v.login.length > 0, { path: ["login"], message: "Enter your WhatsApp number" });

const translationsSchema = z
  .object({
    hi: z.object({ name: optStr(200), description: optStr(1000) }).optional(),
    mr: z.object({ name: optStr(200), description: optStr(1000) }).optional(),
  })
  .optional()
  .default({});

export const hoursSchema = z.object({
  open: hhmm.default("09:00"),
  close: hhmm.default("22:00"),
  closedDays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  note: optStr(200),
});

const mapsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((u) => u === "" || /^https:\/\//.test(u), "Maps link must start with https://")
  .optional()
  .default("");

export const restaurantProfileSchema = z.object({
  name: str(120).min(2, "Restaurant name is required"),
  ownerName: optStr(120),
  mobile: phone,
  whatsapp: phone,
  email: z.union([email, z.literal("")]).optional().default(""),
  address: optStr(300),
  city: optStr(80),
  state: optStr(80),
  pincode: z.string().trim().regex(/^(\d{6})?$/, "PIN code must be 6 digits").optional().default(""),
  mapsUrl,
  description: optStr(500),
  type: optStr(60),
  logo: imageRef,
  cover: imageRef,
  hours: hoursSchema.optional(),
  languages: z.array(z.enum(["en", "hi", "mr"])).min(1).optional(),
  defaultLanguage: z.enum(["en", "hi", "mr"]).optional(),
});

export const adminRestaurantSchema = restaurantProfileSchema.extend({
  slug: z.string().trim().toLowerCase().max(60).optional(),
  status: z.enum(["active", "suspended", "archived"]).optional(),
  expiryBehaviour: z.enum(["unavailable", "keep_visible", "default"]).optional(),
  /** Owner's login WhatsApp number; when set, an owner invitation is created. */
  ownerPhone: z.union([loginPhone, z.literal("")]).optional(),
  /** Optional: the invitation is also emailed when SMTP is configured. */
  ownerEmail: z.union([email, z.literal("")]).optional(),
  planId: z.union([objectId, z.literal("")]).optional(),
  trialDays: z.coerce.number().int().min(0).max(365).optional(),
});

export const categorySchema = z.object({
  name: str(100).min(1, "Category name is required"),
  description: optStr(300),
  translations: translationsSchema,
  image: imageRef,
  isActive: z.boolean().optional().default(true),
});

export const subcategorySchema = z.object({
  categoryId: objectId,
  name: str(100).min(1, "Subcategory name is required"),
  translations: translationsSchema,
  isActive: z.boolean().optional().default(true),
});

export const variantSchema = z.object({
  name: str(40).min(1, "Variant name is required"),
  price,
  discountPrice: price.nullable().optional().default(null),
});

export const menuItemSchema = z
  .object({
    name: str(150).min(1, "Item name is required"),
    description: optStr(1000),
    translations: translationsSchema,
    categoryId: objectId,
    subcategoryId: objectId.nullable().optional().default(null),
    image: imageRef,
    price,
    discountPrice: price.nullable().optional().default(null),
    variants: z.array(variantSchema).max(20).optional().default([]),
    foodType: z.enum(["veg", "nonveg", "egg"]).default("veg"),
    dietary: z.array(str(40)).max(10).optional().default([]),
    allergens: z.array(str(40)).max(15).optional().default([]),
    spicyLevel: z.coerce.number().int().min(0).max(3).optional().default(0),
    isBestseller: z.boolean().optional().default(false),
    isChefSpecial: z.boolean().optional().default(false),
    isTodaySpecial: z.boolean().optional().default(false),
    isAvailable: z.boolean().optional().default(true),
    isActive: z.boolean().optional().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.discountPrice != null && v.discountPrice >= v.price && v.price > 0)
      ctx.addIssue({ code: "custom", path: ["discountPrice"], message: "Discounted price must be lower than the base price" });
    v.variants.forEach((vr, i) => {
      if (vr.discountPrice != null && vr.discountPrice >= vr.price)
        ctx.addIssue({ code: "custom", path: ["variants", i, "discountPrice"], message: `Discount for "${vr.name}" must be lower than its price` });
    });
    const names = v.variants.map((x) => x.name.toLowerCase());
    if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", path: ["variants"], message: "Variant names must be unique" });
  });

export const reorderSchema = z.object({ ids: z.array(objectId).min(1).max(2000) });

export const bulkItemsSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("availability"), ids: z.array(objectId).min(1).max(2000), isAvailable: z.boolean() }),
  z.object({ action: z.literal("active"), ids: z.array(objectId).min(1).max(2000), isActive: z.boolean() }),
  z.object({ action: z.literal("special"), ids: z.array(objectId).min(1).max(2000), isTodaySpecial: z.boolean() }),
  z.object({
    action: z.literal("price"),
    ids: z.array(objectId).min(1).max(2000),
    mode: z.enum(["percent", "amount"]),
    value: z.coerce.number().min(-100000).max(100000),
    round: z.boolean().optional().default(true),
  }),
  z.object({ action: z.literal("move"), ids: z.array(objectId).min(1).max(2000), categoryId: objectId, subcategoryId: objectId.nullable() }),
  z.object({ action: z.literal("delete"), ids: z.array(objectId).min(1).max(2000) }),
]);

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #AA3300");
export const themeSchema = z.object({
  preset: str(40).default("custom"),
  layout: z.enum(["classic", "cards", "minimal", "dark", "traditional"]),
  primaryColor: color,
  secondaryColor: color,
  backgroundColor: color,
  textColor: color,
  fontStyle: z.enum(["modern", "elegant", "friendly", "classic"]),
  headerStyle: z.enum(["cover", "compact", "centered"]),
  showImages: z.boolean(),
  showDescriptions: z.boolean(),
  footerText: optStr(200),
  mode: z.enum(["light", "dark"]),
});

export const staffSchema = z.object({
  name: str(100).min(2, "Name is required"),
  phone: loginPhone,
  email: z.union([email, z.literal("")]).optional().default(""),
  permissions: z.array(z.enum(STAFF_PERMISSIONS)).default([]),
});

export const tableQrSchema = z.object({
  labels: z.array(str(40).min(1)).min(1).max(100),
});

export const planSchema = z.object({
  name: str(80).min(2),
  description: optStr(300),
  priceMonthly: price,
  priceYearly: price,
  trialDays: z.coerce.number().int().min(0).max(365).default(14),
  isActive: z.boolean().default(true),
  limits: z.object({
    maxCategories: z.coerce.number().int().min(1).max(10000),
    maxItems: z.coerce.number().int().min(1).max(100000),
    maxStaff: z.coerce.number().int().min(0).max(1000),
    maxTables: z.coerce.number().int().min(0).max(10000),
    brandedQr: z.boolean(),
    multilingual: z.boolean(),
    analytics: z.boolean(),
    importExport: z.boolean(),
  }),
});

const dateStr = z.coerce.date({ message: "Invalid date" });
export const subscriptionSchema = z.object({
  planId: objectId.nullable(),
  billingCycle: z.enum(["monthly", "yearly", "custom"]),
  isTrial: z.boolean().default(false),
  isSuspended: z.boolean().default(false),
  startDate: dateStr,
  expiryDate: dateStr,
  graceDays: z.coerce.number().int().min(0).max(90).default(3),
  amount: price.default(0),
  notes: optStr(500),
}).refine((s) => s.expiryDate > s.startDate, { path: ["expiryDate"], message: "Expiry must be after the start date" });

export const extendSchema = z.object({
  months: z.coerce.number().int().min(0).max(60).default(0),
  days: z.coerce.number().int().min(0).max(3650).default(0),
});

export const paymentSchema = z.object({
  amount: price.refine((n) => n > 0, "Amount must be greater than zero"),
  method: str(40).default("UPI"),
  reference: optStr(120),
  paidAt: dateStr,
  notes: optStr(300),
  extendMonths: z.coerce.number().int().min(0).max(60).default(0),
});

export const settingsSchema = z.object({
  platformName: str(80).min(2),
  supportPhone: phone,
  supportWhatsapp: phone,
  supportEmail: z.union([email, z.literal("")]).default(""),
  expiringSoonDays: z.coerce.number().int().min(1).max(60),
  defaultGraceDays: z.coerce.number().int().min(0).max(90),
  defaultTrialDays: z.coerce.number().int().min(0).max(365),
  expiryBehaviour: z.enum(["unavailable", "keep_visible"]),
  lockEditingWhenExpired: z.boolean(),
});
