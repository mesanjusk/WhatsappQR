const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });

export function formatINR(n: number | null | undefined) {
  if (n == null || Number.isNaN(n)) return "—";
  return inr.format(n);
}

export function formatDate(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function formatDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

/** YYYY-MM-DD in Asia/Kolkata */
export function istDay(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function to12h(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** Whether the restaurant is open now (IST); handles closing after midnight. */
export function isOpenNow(hours: { open: string; close: string; closedDays: number[] }, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dayIdx = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  if (hours.closedDays?.includes(dayIdx)) return false;
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  const [oh, om] = hours.open.split(":").map(Number);
  const [ch, cm] = hours.close.split(":").map(Number);
  const o = oh * 60 + om;
  const c = ch * 60 + cm;
  if (o === c) return true;
  return o < c ? mins >= o && mins < c : mins >= o || mins < c;
}

/** Widths the media endpoint resizes to (a short list, so resized copies are cached and reused). */
export const MEDIA_WIDTHS = [120, 160, 240, 320, 400, 480, 640, 800, 1200] as const;

/** An image URL sized for display at about `width` pixels (Cloudinary transformation or the media endpoint's ?w=). */
export function imgUrl(url: string | undefined | null, width: number) {
  if (!url) return "";
  if (url.startsWith("https://res.cloudinary.com/") && url.includes("/upload/")) {
    return url.replace("/upload/", `/upload/f_auto,q_auto,c_limit,w_${width}/`);
  }
  if (/^\/api\/media\/[a-f\d]{24}$/i.test(url)) {
    const w = MEDIA_WIDTHS.find((x) => x >= width) ?? MEDIA_WIDTHS[MEDIA_WIDTHS.length - 1];
    return `${url}?w=${w}`;
  }
  return url;
}
