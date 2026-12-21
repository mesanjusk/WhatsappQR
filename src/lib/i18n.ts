import type { LangCode, Translations } from "./types";

export const LANGS: { code: LangCode; label: string; native: string }[] = [
  { code: "en", label: "English", native: "English" },
  { code: "hi", label: "Hindi", native: "हिन्दी" },
  { code: "mr", label: "Marathi", native: "मराठी" },
];

/** Returns the translated field, falling back to the default (English) value. */
export function tr(base: string, translations: Translations | undefined, lang: LangCode, field: "name" | "description" = "name") {
  if (lang === "en") return base;
  const v = translations?.[lang]?.[field];
  return v && v.trim() ? v : base;
}

const UI = {
  en: {
    search: "Search dishes…", all: "All", veg: "Veg", nonveg: "Non-Veg", egg: "Egg", soldOut: "Sold out",
    bestseller: "Bestseller", chefSpecial: "Chef's special", todaysSpecial: "Today's Specials", spicy: "Spicy",
    call: "Call", whatsapp: "WhatsApp", directions: "Directions", open: "Open", closed: "Closed", hours: "Hours",
    noResults: "No dishes match your search.", about: "About", poweredBy: "Powered by", table: "Table",
    language: "Language", items: "items", unavailableTitle: "Menu temporarily unavailable",
    unavailableBody: "This menu is not available right now. Please ask the staff for assistance.", closedToday: "Closed today",
  },
  hi: {
    search: "व्यंजन खोजें…", all: "सभी", veg: "शाकाहारी", nonveg: "मांसाहारी", egg: "अंडा", soldOut: "समाप्त",
    bestseller: "बेस्टसेलर", chefSpecial: "शेफ स्पेशल", todaysSpecial: "आज के स्पेशल", spicy: "तीखा",
    call: "कॉल करें", whatsapp: "व्हाट्सऐप", directions: "रास्ता", open: "खुला", closed: "बंद", hours: "समय",
    noResults: "कोई व्यंजन नहीं मिला।", about: "जानकारी", poweredBy: "द्वारा संचालित", table: "टेबल",
    language: "भाषा", items: "व्यंजन", unavailableTitle: "मेनू अस्थायी रूप से उपलब्ध नहीं है",
    unavailableBody: "यह मेनू अभी उपलब्ध नहीं है। कृपया स्टाफ से संपर्क करें।", closedToday: "आज बंद",
  },
  mr: {
    search: "पदार्थ शोधा…", all: "सर्व", veg: "शाकाहारी", nonveg: "मांसाहारी", egg: "अंडी", soldOut: "संपले",
    bestseller: "बेस्टसेलर", chefSpecial: "शेफ स्पेशल", todaysSpecial: "आजचे स्पेशल", spicy: "तिखट",
    call: "कॉल करा", whatsapp: "व्हॉट्सॲप", directions: "दिशा", open: "उघडे", closed: "बंद", hours: "वेळ",
    noResults: "कोणताही पदार्थ सापडला नाही.", about: "माहिती", poweredBy: "द्वारे संचालित", table: "टेबल",
    language: "भाषा", items: "पदार्थ", unavailableTitle: "मेनू तात्पुरता उपलब्ध नाही",
    unavailableBody: "हा मेनू सध्या उपलब्ध नाही. कृपया कर्मचाऱ्यांशी संपर्क साधा.", closedToday: "आज बंद",
  },
} as const;

export type UiKey = keyof (typeof UI)["en"];
export function ui(lang: LangCode, key: UiKey): string {
  return UI[lang]?.[key] ?? UI.en[key];
}
