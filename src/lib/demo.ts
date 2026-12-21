import "server-only";
import { formatPhone } from "./phone";
import { ObjectId } from "mongodb";
import { cols } from "./db";
import { createRestaurant } from "./restaurants";
import { hashPassword } from "./auth/password";
import { randomToken } from "./crypto";
import { THEME_PRESETS } from "./themes";
import type { FoodType, MenuItemDoc, Translations } from "./types";

type DemoItem = [name: string, price: number, foodType: FoodType, extra?: Partial<MenuItemDoc> & { hi?: string; mr?: string }];
type DemoCat = { name: string; hi: string; mr: string; subs?: Record<string, DemoItem[]>; items?: DemoItem[] };

const MENU_A: DemoCat[] = [
  {
    name: "Starters", hi: "स्टार्टर्स", mr: "स्टार्टर्स",
    subs: {
      "Paneer Starters": [
        ["Paneer Tikka", 260, "veg", { description: "Cottage cheese cubes marinated in yoghurt and spices, chargrilled in the tandoor.", isBestseller: true, hi: "पनीर टिक्का", mr: "पनीर टिक्का" }],
        ["Paneer Chilli Dry", 240, "veg", { spicyLevel: 2, hi: "पनीर चिली", mr: "पनीर चिली" }],
      ],
      "Non-Veg Starters": [
        ["Chicken Tandoori", 0, "nonveg", { variants: [{ name: "Half", price: 220 }, { name: "Full", price: 400 }], isChefSpecial: true, hi: "तंदूरी चिकन", mr: "तंदूरी चिकन" }],
        ["Egg Pakoda", 120, "egg", { hi: "अंडा पकोड़ा", mr: "अंडा भजी" }],
      ],
    },
  },
  {
    name: "Main Course", hi: "मुख्य व्यंजन", mr: "मुख्य जेवण",
    subs: {
      Paneer: [["Paneer Butter Masala", 280, "veg", { isBestseller: true, description: "Rich tomato-butter gravy finished with cream.", hi: "पनीर बटर मसाला", mr: "पनीर बटर मसाला" }]],
      Dal: [["Dal Tadka", 160, "veg", { variants: [{ name: "Half", price: 100 }, { name: "Full", price: 160 }], hi: "दाल तड़का", mr: "डाळ तडका" }]],
      Chicken: [["Butter Chicken", 0, "nonveg", { variants: [{ name: "Half", price: 220 }, { name: "Full", price: 380 }], isTodaySpecial: true, hi: "बटर चिकन", mr: "बटर चिकन" }]],
    },
  },
  {
    name: "Indian Breads", hi: "रोटियाँ", mr: "भाकरी व रोटी",
    items: [["Butter Naan", 50, "veg", { hi: "बटर नान", mr: "बटर नान" }], ["Tandoori Roti", 25, "veg", { hi: "तंदूरी रोटी", mr: "तंदूरी रोटी" }]],
  },
  {
    name: "Beverages", hi: "पेय", mr: "पेये",
    items: [
      ["Masala Chaas", 40, "veg", { hi: "मसाला छाछ", mr: "मसाला ताक" }],
      ["Fresh Lime Soda", 0, "veg", { variants: [{ name: "250 ml", price: 50 }, { name: "500 ml", price: 80 }] }],
      ["Cold Coffee", 120, "veg", { discountPrice: 99, isAvailable: false }],
    ],
  },
];

const MENU_B: DemoCat[] = [
  {
    name: "Breakfast", hi: "नाश्ता", mr: "न्याहारी",
    items: [
      ["Poha", 50, "veg", { isTodaySpecial: true, hi: "पोहा", mr: "पोहे" }],
      ["Masala Omelette", 80, "egg", { variants: [{ name: "Single", price: 60 }, { name: "Double", price: 100 }] }],
    ],
  },
  {
    name: "South Indian", hi: "दक्षिण भारतीय", mr: "दाक्षिणात्य",
    items: [["Masala Dosa", 110, "veg", { isBestseller: true, hi: "मसाला डोसा", mr: "मसाला डोसा" }], ["Idli Sambar", 70, "veg"]],
  },
  {
    name: "Desserts", hi: "मिठाई", mr: "गोड पदार्थ",
    items: [["Gulab Jamun", 60, "veg", { hi: "गुलाब जामुन", mr: "गुलाबजाम" }]],
  },
];

async function seedMenu(restaurantId: ObjectId, menu: DemoCat[]) {
  const c = await cols();
  const now = new Date();
  let ci = 0;
  for (const cat of menu) {
    const catId = new ObjectId();
    await c.categories.insertOne({
      _id: catId, restaurantId, name: cat.name, description: "", translations: { hi: { name: cat.hi }, mr: { name: cat.mr } }, image: null,
      isActive: true, sortOrder: ci++, createdAt: now, updatedAt: now, deletedAt: null, isDemo: true,
    });
    const groups: [string | null, DemoItem[]][] = [...Object.entries(cat.subs ?? {}), ...(cat.items ? [[null, cat.items] as [null, DemoItem[]]] : [])];
    let si = 0;
    let ii = 0;
    for (const [subName, items] of groups) {
      let subId: ObjectId | null = null;
      if (subName) {
        subId = new ObjectId();
        await c.subcategories.insertOne({ _id: subId, restaurantId, categoryId: catId, name: subName, translations: {}, isActive: true, sortOrder: si++, createdAt: now, updatedAt: now, deletedAt: null, isDemo: true });
      }
      for (const [name, price, foodType, extra = {}] of items) {
        const { hi, mr, ...rest } = extra;
        const translations: Translations = {};
        if (hi) translations.hi = { name: hi };
        if (mr) translations.mr = { name: mr };
        await c.menuItems.insertOne({
          _id: new ObjectId(), restaurantId, categoryId: catId, subcategoryId: subId, name, description: "", translations, image: null,
          price: price || rest.variants?.[0]?.price || 0, discountPrice: null, variants: [], foodType, dietary: [], allergens: [], spicyLevel: 0,
          isBestseller: false, isChefSpecial: false, isTodaySpecial: false, isAvailable: true, isActive: true, sortOrder: ii++,
          createdAt: now, updatedAt: now, deletedAt: null, isDemo: true, ...rest,
        });
      }
    }
  }
}

/** Creates two demo restaurants with owners. Returns generated credentials once. */
export async function createDemoData() {
  const c = await cols();
  if (await c.restaurants.findOne({ isDemo: true, deletedAt: null })) throw new Error("Demo data already exists. Remove it first.");
  const out: { restaurant: string; slug: string; login: string; password: string }[] = [];
  const specs = [
    { name: "Spice Garden Family Restaurant", slug: "spice-garden-demo", city: "Nagpur", type: "Family Restaurant", phone: "919000000001", menu: MENU_A, preset: "traditional-thali" },
    { name: "Cafe Mahi", slug: "cafe-mahi-demo", city: "Pune", type: "Café", phone: "919000000002", menu: MENU_B, preset: "cafe-latte" },
  ];
  for (const s of specs) {
    const r = await createRestaurant(
      {
        name: s.name, slug: s.slug, city: s.city, state: "Maharashtra", type: s.type, ownerName: "Demo Owner", mobile: "+91 90000 00000", whatsapp: "+91 90000 00000",
        address: "Demo Road", pincode: "440001", description: "Demo restaurant for testing. Safe to remove.", hours: { open: "10:00", close: "23:00", closedDays: [], note: "" },
      },
      { isDemo: true, trialDays: 30 },
    );
    const preset = THEME_PRESETS.find((p) => p.id === s.preset)!.theme;
    await c.themes.updateOne({ restaurantId: r._id }, { $set: { ...preset, updatedAt: new Date() } });
    await seedMenu(r._id, s.menu);
    const password = `Demo-${randomToken(9)}1`;
    const now = new Date();
    await c.users.insertOne({
      _id: new ObjectId(), email: "", name: `${s.name} Owner`, phone: s.phone, passwordHash: await hashPassword(password), role: "RESTAURANT_OWNER",
      restaurantId: r._id, permissions: [], status: "active", sessionVersion: 1, createdAt: now, updatedAt: now, deletedAt: null, isDemo: true,
    });
    out.push({ restaurant: s.name, slug: r.slug, login: formatPhone(s.phone), password });
  }
  return out;
}

/** Removes every record flagged isDemo (and everything linked to demo restaurants). */
export async function removeDemoData() {
  const c = await cols();
  const ids = (await c.restaurants.find({ isDemo: true }, { projection: { _id: 1 } }).toArray()).map((r) => r._id);
  const byR = { restaurantId: { $in: ids } };
  const [users] = await Promise.all([c.users.find({ $or: [{ isDemo: true }, byR] }).toArray()]);
  await c.sessions.deleteMany({ userId: { $in: users.map((u) => u._id) } });
  const results = await Promise.all([
    c.users.deleteMany({ $or: [{ isDemo: true }, byR] }), c.categories.deleteMany(byR), c.subcategories.deleteMany(byR), c.menuItems.deleteMany(byR),
    c.themes.deleteMany(byR), c.qrCodes.deleteMany(byR), c.subscriptions.deleteMany(byR), c.payments.deleteMany(byR), c.scanAnalytics.deleteMany(byR),
    c.media.deleteMany(byR), c.restaurants.deleteMany({ _id: { $in: ids } }),
  ]);
  return { restaurants: ids.length, records: results.reduce((s, r) => s + r.deletedCount, 0) };
}
