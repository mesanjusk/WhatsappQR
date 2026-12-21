import "server-only";
import type { ObjectId } from "mongodb";
import { cols } from "./db";
import { istDay } from "./format";

export async function getOverview(restaurantId: ObjectId) {
  const c = await cols();
  const f = { restaurantId, deletedAt: null };
  const since = istDay(new Date(Date.now() - 6 * 864e5));
  const [categories, subcategories, dishes, available, soldOut, specials, scans, scans7, hidden] = await Promise.all([
    c.categories.countDocuments(f),
    c.subcategories.countDocuments(f),
    c.menuItems.countDocuments(f),
    c.menuItems.countDocuments({ ...f, isAvailable: true, isActive: true }),
    c.menuItems.countDocuments({ ...f, isAvailable: false }),
    c.menuItems.countDocuments({ ...f, isTodaySpecial: true, isActive: true }),
    c.scanAnalytics.countDocuments({ restaurantId, type: "visit" }),
    c.scanAnalytics.countDocuments({ restaurantId, type: "visit", day: { $gte: since } }),
    c.menuItems.countDocuments({ ...f, isActive: false }),
  ]);
  return { categories, subcategories, dishes, available, soldOut, specials, scans, scans7, hidden };
}
