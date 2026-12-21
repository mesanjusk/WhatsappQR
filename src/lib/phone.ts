/**
 * Phone numbers used as login IDs for restaurant owners and staff.
 * Stored normalized as digits with country code, e.g. "919876543210".
 */

/** Normalizes user input to digits with country code, or null if it is not a valid mobile number. */
export function normalizePhone(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim();
  if (!raw || raw.includes("@")) return null;
  let d = raw.replace(/\D/g, "");
  if (raw.startsWith("00")) d = d.replace(/^00/, "");
  else if (!raw.startsWith("+")) d = d.replace(/^0+/, "");
  if (d.length === 10) d = `91${d}`;
  if (d.length < 11 || d.length > 15) return null;
  // Indian mobile numbers start with 6–9.
  if (d.startsWith("91") && d.length === 12 && !/^[6-9]/.test(d.slice(2))) return null;
  return d;
}

/** "919876543210" → "+91 98765 43210" (other countries: "+<digits>"). */
export function formatPhone(normalized: string | null | undefined): string {
  if (!normalized) return "";
  if (normalized.startsWith("91") && normalized.length === 12) return `+91 ${normalized.slice(2, 7)} ${normalized.slice(7)}`;
  return `+${normalized}`;
}

/** wa.me link with a pre-filled message, e.g. to share an invitation or reset link. */
export function whatsappShareLink(normalized: string, text: string): string {
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
