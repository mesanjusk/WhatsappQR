import "server-only";
import type { ObjectId } from "mongodb";
import { cols } from "./db";
import { istDay } from "./format";

const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python-requests|axios|node-fetch|go-http|java\/|okhttp|semrush|ahrefs|bingpreview|embedly|discordbot|skypeuripreview/i;

export function isBot(ua: string) {
  return !ua || BOT_RE.test(ua);
}

export function deviceOf(ua: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) return "mobile";
  return "desktop";
}

export interface Range {
  from: string; // YYYY-MM-DD
  to: string;
}

export function rangeFromQuery(sp: URLSearchParams): Range {
  const days = Math.min(366, Math.max(1, Number(sp.get("days")) || 30));
  const isDay = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const to = isDay(sp.get("to")) ? sp.get("to")! : istDay();
  const from = isDay(sp.get("from")) ? sp.get("from")! : istDay(new Date(Date.now() - (days - 1) * 864e5));
  return from <= to ? { from, to } : { from: to, to: from };
}

function eachDay(r: Range) {
  const out: string[] = [];
  const d = new Date(r.from + "T00:00:00Z");
  const end = new Date(r.to + "T00:00:00Z");
  while (d <= end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function isoWeek(day: string) {
  const d = new Date(day + "T00:00:00Z");
  const dayNum = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThursday.getTime()) / 864e5 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/**
 * Aggregated analytics for one restaurant (or the whole platform when
 * restaurantId is null — super admin only; callers enforce that).
 */
export async function getAnalytics(restaurantId: ObjectId | null, range: Range) {
  const { scanAnalytics, categories, menuItems, restaurants } = await cols();
  const match: Record<string, unknown> = { day: { $gte: range.from, $lte: range.to } };
  if (restaurantId) match.restaurantId = restaurantId;

  const [byDay, devices, sources, tables, topCats, topItems, topRestaurants, orders] = await Promise.all([
    scanAnalytics
      .aggregate<{ _id: string; visits: number; unique: number }>([
        { $match: { ...match, type: "visit" } },
        { $group: { _id: "$day", visits: { $sum: 1 }, u: { $addToSet: "$visitorHash" } } },
        { $project: { visits: 1, unique: { $size: "$u" } } },
      ])
      .toArray(),
    scanAnalytics.aggregate<{ _id: string; count: number }>([{ $match: { ...match, type: "visit" } }, { $group: { _id: "$device", count: { $sum: 1 } } }]).toArray(),
    scanAnalytics.aggregate<{ _id: string; count: number }>([{ $match: { ...match, type: "visit" } }, { $group: { _id: "$source", count: { $sum: 1 } } }]).toArray(),
    restaurantId
      ? scanAnalytics
          .aggregate<{ _id: string; count: number }>([
            { $match: { ...match, type: "visit", tableCode: { $ne: null } } },
            { $group: { _id: "$tableCode", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 50 },
          ])
          .toArray()
      : Promise.resolve([]),
    scanAnalytics
      .aggregate<{ _id: ObjectId; count: number }>([
        { $match: { ...match, type: "category" } },
        { $group: { _id: "$categoryId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ])
      .toArray(),
    scanAnalytics
      .aggregate<{ _id: ObjectId; count: number }>([
        { $match: { ...match, type: "item" } },
        { $group: { _id: "$itemId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ])
      .toArray(),
    restaurantId
      ? Promise.resolve([])
      : scanAnalytics
          .aggregate<{ _id: ObjectId; count: number }>([
            { $match: { ...match, type: "visit" } },
            { $group: { _id: "$restaurantId", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 10 },
          ])
          .toArray(),
    scanAnalytics.countDocuments({ ...match, type: "order" }),
  ]);

  const [catDocs, itemDocs, restDocs] = await Promise.all([
    categories.find({ _id: { $in: topCats.map((c) => c._id).filter(Boolean) } }, { projection: { name: 1 } }).toArray(),
    menuItems.find({ _id: { $in: topItems.map((c) => c._id).filter(Boolean) } }, { projection: { name: 1 } }).toArray(),
    restaurants.find({ _id: { $in: topRestaurants.map((c) => c._id) } }, { projection: { name: 1 } }).toArray(),
  ]);
  const nameOf = (docs: { _id: ObjectId; name: string }[], id: ObjectId) => docs.find((d) => d._id.equals(id))?.name ?? "(deleted)";

  const dayMap = new Map(byDay.map((d) => [d._id, d]));
  const daily = eachDay(range).map((day) => ({ day, visits: dayMap.get(day)?.visits ?? 0, unique: dayMap.get(day)?.unique ?? 0 }));
  const weeklyMap = new Map<string, number>();
  const monthlyMap = new Map<string, number>();
  for (const d of daily) {
    weeklyMap.set(isoWeek(d.day), (weeklyMap.get(isoWeek(d.day)) ?? 0) + d.visits);
    monthlyMap.set(d.day.slice(0, 7), (monthlyMap.get(d.day.slice(0, 7)) ?? 0) + d.visits);
  }
  const totalVisits = daily.reduce((s, d) => s + d.visits, 0);
  // Unique across the whole range (a visitor hash rotates daily, so this is an estimate).
  const uniqueTotal = daily.reduce((s, d) => s + d.unique, 0);

  return {
    range,
    totals: { visits: totalVisits, estimatedUnique: uniqueTotal, qr: sources.find((s) => s._id === "qr")?.count ?? 0, table: sources.find((s) => s._id === "table")?.count ?? 0, direct: sources.find((s) => s._id === "direct")?.count ?? 0, whatsappOrders: orders },
    daily,
    weekly: [...weeklyMap].map(([week, visits]) => ({ week, visits })),
    monthly: [...monthlyMap].map(([month, visits]) => ({ month, visits })),
    devices: (["mobile", "tablet", "desktop"] as const).map((d) => ({ device: d, count: devices.find((x) => x._id === d)?.count ?? 0 })),
    tables: tables.map((t) => ({ table: t._id, count: t.count })),
    topCategories: topCats.filter((c) => c._id).map((c) => ({ name: nameOf(catDocs, c._id), count: c.count })),
    topItems: topItems.filter((c) => c._id).map((c) => ({ name: nameOf(itemDocs, c._id), count: c.count })),
    topRestaurants: topRestaurants.map((c) => ({ name: nameOf(restDocs, c._id), count: c.count })),
  };
}

export type AnalyticsResult = Awaited<ReturnType<typeof getAnalytics>>;
