import type { Db } from "mongodb";

/**
 * Creates indexes and light $jsonSchema validators. Idempotent; runs once per
 * server instance on first connection and via `npm run db:indexes`.
 */
export async function ensureIndexes(db: Db) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));

  const validators: Record<string, object> = {
    users: {
      bsonType: "object",
      required: ["role", "status", "createdAt"],
      properties: {
        email: { bsonType: "string" },
        phone: { bsonType: "string" },
        role: { enum: ["SUPER_ADMIN", "RESTAURANT_OWNER", "RESTAURANT_STAFF"] },
        status: { enum: ["active", "invited", "disabled"] },
      },
    },
    restaurants: {
      bsonType: "object",
      required: ["name", "slug", "status", "createdAt"],
      properties: {
        slug: { bsonType: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" },
        status: { enum: ["active", "suspended", "archived"] },
      },
    },
    categories: { bsonType: "object", required: ["restaurantId", "name"], properties: { restaurantId: { bsonType: "objectId" } } },
    subcategories: {
      bsonType: "object",
      required: ["restaurantId", "categoryId", "name"],
      properties: { restaurantId: { bsonType: "objectId" }, categoryId: { bsonType: "objectId" } },
    },
    menuItems: {
      bsonType: "object",
      required: ["restaurantId", "categoryId", "name", "price"],
      properties: {
        restaurantId: { bsonType: "objectId" },
        price: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 },
        foodType: { enum: ["veg", "nonveg", "egg"] },
      },
    },
    qrCodes: { bsonType: "object", required: ["restaurantId", "type"], properties: { restaurantId: { bsonType: "objectId" } } },
    themes: { bsonType: "object", required: ["restaurantId"], properties: { restaurantId: { bsonType: "objectId" } } },
    subscriptions: { bsonType: "object", required: ["restaurantId", "expiryDate"], properties: { restaurantId: { bsonType: "objectId" } } },
    payments: {
      bsonType: "object",
      required: ["restaurantId", "amount"],
      properties: { amount: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 } },
    },
    scanAnalytics: { bsonType: "object", required: ["restaurantId", "type", "day"], properties: { restaurantId: { bsonType: "objectId" } } },
  };

  for (const [name, schema] of Object.entries(validators)) {
    if (!existing.has(name)) {
      await db.createCollection(name, { validator: { $jsonSchema: schema }, validationLevel: "moderate" });
    } else {
      await db.command({ collMod: name, validator: { $jsonSchema: schema }, validationLevel: "moderate" }).catch(() => {});
    }
  }

  // Email and WhatsApp number are each unique when present (restaurant users may have no email).
  const userIndexes = await db.collection("users").indexes().catch(() => []);
  if (userIndexes.some((i) => i.name === "email_unique" && !i.partialFilterExpression)) await db.collection("users").dropIndex("email_unique");
  await Promise.all([
    db.collection("users").createIndexes([
      { key: { email: 1 }, name: "email_unique", unique: true, partialFilterExpression: { email: { $gt: "" } } },
      { key: { phone: 1 }, name: "phone_unique", unique: true, partialFilterExpression: { phone: { $gt: "" } } },
      { key: { restaurantId: 1, role: 1 } },
    ]),
    db.collection("menuImports").createIndexes([
      { key: { restaurantId: 1, key: 1 }, name: "import_key_unique", unique: true },
      { key: { restaurantId: 1, createdAt: -1 } },
    ]),
    db.collection("menuImportBackups").createIndexes([{ key: { importId: 1 } }, { key: { restaurantId: 1 } }]),
    db.collection("photoLibrary").createIndexes([
      { key: { key: 1 }, name: "library_key_unique", unique: true },
      { key: { createdAt: -1 } },
    ]),
    db.collection("sessions").createIndexes([
      { key: { tokenHash: 1 }, unique: true },
      { key: { userId: 1 } },
      { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ]),
    db.collection("tokens").createIndexes([
      { key: { tokenHash: 1 }, unique: true },
      { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
    ]),
    db.collection("restaurants").createIndexes([
      { key: { slug: 1 }, name: "slug_unique", unique: true },
      { key: { previousSlugs: 1 } },
      { key: { status: 1, createdAt: -1 } },
      { key: { name: "text", city: "text", ownerName: "text" }, name: "restaurant_text" },
    ]),
    db.collection("categories").createIndexes([{ key: { restaurantId: 1, deletedAt: 1, sortOrder: 1 } }]),
    db.collection("subcategories").createIndexes([{ key: { restaurantId: 1, categoryId: 1, deletedAt: 1, sortOrder: 1 } }]),
    db.collection("menuItems").createIndexes([
      { key: { restaurantId: 1, deletedAt: 1, categoryId: 1, sortOrder: 1 } },
      { key: { restaurantId: 1, isTodaySpecial: 1 } },
    ]),
    db.collection("themes").createIndexes([{ key: { restaurantId: 1 }, unique: true }]),
    db.collection("qrCodes").createIndexes([
      { key: { restaurantId: 1, type: 1, deletedAt: 1 } },
      { key: { restaurantId: 1, tableCode: 1 } },
    ]),
    db.collection("subscriptions").createIndexes([
      { key: { restaurantId: 1 }, unique: true },
      { key: { expiryDate: 1 } },
    ]),
    db.collection("payments").createIndexes([{ key: { restaurantId: 1, paidAt: -1 } }, { key: { paidAt: -1 } }]),
    db.collection("scanAnalytics").createIndexes([
      { key: { restaurantId: 1, type: 1, day: 1 } },
      { key: { day: 1, type: 1 } },
      // Keep raw analytics for two years, then purge automatically.
      { key: { createdAt: 1 }, expireAfterSeconds: 60 * 60 * 24 * 730 },
    ]),
    db.collection("auditLogs").createIndexes([{ key: { restaurantId: 1, createdAt: -1 } }, { key: { createdAt: -1 } }]),
    db.collection("media").createIndexes([{ key: { restaurantId: 1 } }]),
    db.collection("rateLimits").createIndexes([{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }]),
  ]);
}
