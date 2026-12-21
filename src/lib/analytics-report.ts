import type { AnalyticsResult } from "./analytics";
import { toCsv } from "./csv";

export function analyticsCsv(a: AnalyticsResult, title: string) {
  const rows: (string | number)[][] = [
    [title], [`Period`, `${a.range.from} to ${a.range.to}`], [],
    ["Total visits", a.totals.visits], ["Estimated unique visitors", a.totals.estimatedUnique], ["QR scans (main QR)", a.totals.qr], ["Table QR scans", a.totals.table], ["Direct / link visits", a.totals.direct], ["WhatsApp orders sent", a.totals.whatsappOrders], [],
    ["Date", "Visits", "Estimated unique"], ...a.daily.map((d) => [d.day, d.visits, d.unique]), [],
    ["Device", "Visits"], ...a.devices.map((d) => [d.device, d.count]), [],
    ["Table", "Visits"], ...a.tables.map((d) => [d.table, d.count]), [],
    ["Popular category", "Opens"], ...a.topCategories.map((d) => [d.name, d.count]), [],
    ["Popular item", "Interactions"], ...a.topItems.map((d) => [d.name, d.count]),
  ];
  if (a.topRestaurants.length) rows.push([], ["Restaurant", "Visits"], ...a.topRestaurants.map((d) => [d.name, d.count]));
  return toCsv(rows);
}
