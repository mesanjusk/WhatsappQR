import "server-only";
import { MongoClient, type Db, ObjectId } from "mongodb";
import { env } from "./env";
import type {
  AuditLogDoc, CategoryDoc, GlobalSettingsDoc, MediaDoc, MenuItemDoc, PaymentDoc, QrCodeDoc, RateLimitDoc,
  RestaurantDoc, ScanEventDoc, SessionDoc, SubcategoryDoc, SubscriptionDoc, SubscriptionPlanDoc, ThemeDoc, TokenDoc, UserDoc,
} from "./types";
import { ensureIndexes } from "./indexes";

type GlobalMongo = { client?: MongoClient; promise?: Promise<MongoClient>; indexed?: Promise<void> };
const g = globalThis as unknown as { __skqrMongo?: GlobalMongo };
const cache: GlobalMongo = (g.__skqrMongo ??= {});

/** Reuses one MongoClient per serverless instance (and across dev HMR reloads). */
export async function getDb(): Promise<Db> {
  if (!cache.promise) {
    cache.promise = new MongoClient(env.mongoUri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      appName: "skqrmenu",
    }).connect();
    cache.promise.catch(() => {
      cache.promise = undefined;
    });
  }
  const client = await cache.promise;
  const db = client.db(env.mongoDb);
  if (!cache.indexed) {
    cache.indexed = ensureIndexes(db).catch((e) => {
      cache.indexed = undefined;
      console.error("[db] ensureIndexes failed", e);
    });
  }
  await cache.indexed;
  return db;
}

export async function cols() {
  const db = await getDb();
  return {
    db,
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    tokens: db.collection<TokenDoc>("tokens"),
    restaurants: db.collection<RestaurantDoc>("restaurants"),
    categories: db.collection<CategoryDoc>("categories"),
    subcategories: db.collection<SubcategoryDoc>("subcategories"),
    menuItems: db.collection<MenuItemDoc>("menuItems"),
    themes: db.collection<ThemeDoc>("themes"),
    qrCodes: db.collection<QrCodeDoc>("qrCodes"),
    subscriptions: db.collection<SubscriptionDoc>("subscriptions"),
    subscriptionPlans: db.collection<SubscriptionPlanDoc>("subscriptionPlans"),
    payments: db.collection<PaymentDoc>("payments"),
    scanAnalytics: db.collection<ScanEventDoc>("scanAnalytics"),
    auditLogs: db.collection<AuditLogDoc>("auditLogs"),
    settings: db.collection<GlobalSettingsDoc>("settings"),
    media: db.collection<MediaDoc>("media"),
    rateLimits: db.collection<RateLimitDoc>("rateLimits"),
  };
}

export function oid(id: unknown): ObjectId | null {
  if (id instanceof ObjectId) return id;
  if (typeof id === "string" && ObjectId.isValid(id) && /^[a-f\d]{24}$/i.test(id)) return new ObjectId(id);
  return null;
}

export async function pingDb(): Promise<boolean> {
  const db = await getDb();
  const r = await db.command({ ping: 1 });
  return r.ok === 1;
}

export { ObjectId };
