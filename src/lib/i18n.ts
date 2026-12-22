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
    add: "Add", options: "options", yourOrder: "Your order", viewOrder: "View order", subtotal: "Subtotal", total: "Total",
    deliveryCharge: "Delivery charge", orderType: "Order type", dine_in: "Dine-in", takeaway: "Takeaway", delivery: "Delivery",
    yourName: "Your name", phoneOptional: "Phone (optional)", tableNumber: "Table number", deliveryAddress: "Delivery address",
    notesOptional: "Note for the restaurant (optional)", notesPlaceholder: "e.g. less spicy, no onion", sendWhatsApp: "Send order on WhatsApp",
    clearOrder: "Clear order", sentHint: "WhatsApp opened with your order. Tap send there, and the restaurant will confirm.",
    minOrderMsg: "Minimum order is", closedOrderMsg: "The restaurant is closed now and is not taking orders.",
    errName: "Please enter your name.", errTable: "Please enter your table number.", errAddress: "Please enter your full delivery address.",
    emptyCart: "Your order is empty.", payAtRestaurant: "No online payment. Pay at the restaurant or on delivery.", inCart: "in order", done: "Done",
    search: "Search dishes…", all: "All", veg: "Veg", nonveg: "Non-Veg", egg: "Egg", soldOut: "Sold out",
    bestseller: "Bestseller", chefSpecial: "Chef's special", todaysSpecial: "Today's Specials", spicy: "Spicy",
    call: "Call", whatsapp: "WhatsApp", directions: "Directions", open: "Open", closed: "Closed", hours: "Hours",
    noResults: "No dishes match your search.", about: "About", poweredBy: "Powered by", table: "Table",
    language: "Language", items: "items", unavailableTitle: "Menu temporarily unavailable",
    unavailableBody: "This menu is not available right now. Please ask the staff for assistance.", closedToday: "Closed today", menu: "Menu", pureVeg: "Pure Veg", more: "more", dishes: "dishes", browseMenu: "Browse menu", categories: "Categories", whoLabel: "Room no. / Table no. / Name", instructions: "Instructions / Notes", errWho: "Please enter your room no., table no. or name.",
  },
  hi: {
    add: "जोड़ें", options: "विकल्प", yourOrder: "आपका ऑर्डर", viewOrder: "ऑर्डर देखें", subtotal: "उप-योग", total: "कुल",
    deliveryCharge: "डिलीवरी शुल्क", orderType: "ऑर्डर का प्रकार", dine_in: "यहीं खाएं", takeaway: "पार्सल", delivery: "होम डिलीवरी",
    yourName: "आपका नाम", phoneOptional: "फ़ोन (वैकल्पिक)", tableNumber: "टेबल नंबर", deliveryAddress: "डिलीवरी पता",
    notesOptional: "रेस्टोरेंट के लिए नोट (वैकल्पिक)", notesPlaceholder: "जैसे कम तीखा, बिना प्याज़", sendWhatsApp: "व्हाट्सऐप पर ऑर्डर भेजें",
    clearOrder: "ऑर्डर हटाएं", sentHint: "व्हाट्सऐप में आपका ऑर्डर खुल गया है। वहाँ भेजें दबाएँ, रेस्टोरेंट पुष्टि करेगा।",
    minOrderMsg: "न्यूनतम ऑर्डर", closedOrderMsg: "रेस्टोरेंट अभी बंद है और ऑर्डर नहीं ले रहा है।",
    errName: "कृपया अपना नाम लिखें।", errTable: "कृपया टेबल नंबर लिखें।", errAddress: "कृपया पूरा डिलीवरी पता लिखें।",
    emptyCart: "आपका ऑर्डर खाली है।", payAtRestaurant: "ऑनलाइन भुगतान नहीं। रेस्टोरेंट में या डिलीवरी पर भुगतान करें।", inCart: "ऑर्डर में", done: "ठीक है",
    search: "व्यंजन खोजें…", all: "सभी", veg: "शाकाहारी", nonveg: "मांसाहारी", egg: "अंडा", soldOut: "समाप्त",
    bestseller: "बेस्टसेलर", chefSpecial: "शेफ स्पेशल", todaysSpecial: "आज के स्पेशल", spicy: "तीखा",
    call: "कॉल करें", whatsapp: "व्हाट्सऐप", directions: "रास्ता", open: "खुला", closed: "बंद", hours: "समय",
    noResults: "कोई व्यंजन नहीं मिला।", about: "जानकारी", poweredBy: "द्वारा संचालित", table: "टेबल",
    language: "भाषा", items: "व्यंजन", unavailableTitle: "मेनू अस्थायी रूप से उपलब्ध नहीं है",
    unavailableBody: "यह मेनू अभी उपलब्ध नहीं है। कृपया स्टाफ से संपर्क करें।", closedToday: "आज बंद", menu: "मेनू", pureVeg: "शुद्ध शाकाहारी", more: "और पढ़ें", dishes: "व्यंजन", browseMenu: "मेनू देखें", categories: "श्रेणियाँ", whoLabel: "कमरा नं. / टेबल नं. / नाम", instructions: "निर्देश / नोट्स", errWho: "कृपया कमरा नं., टेबल नं. या नाम लिखें।",
  },
  mr: {
    add: "जोडा", options: "पर्याय", yourOrder: "तुमची ऑर्डर", viewOrder: "ऑर्डर पहा", subtotal: "उप-एकूण", total: "एकूण",
    deliveryCharge: "डिलिव्हरी शुल्क", orderType: "ऑर्डरचा प्रकार", dine_in: "इथेच खा", takeaway: "पार्सल", delivery: "होम डिलिव्हरी",
    yourName: "तुमचे नाव", phoneOptional: "फोन (ऐच्छिक)", tableNumber: "टेबल नंबर", deliveryAddress: "डिलिव्हरी पत्ता",
    notesOptional: "रेस्टॉरंटसाठी टीप (ऐच्छिक)", notesPlaceholder: "उदा. कमी तिखट, कांदा नको", sendWhatsApp: "व्हॉट्सॲपवर ऑर्डर पाठवा",
    clearOrder: "ऑर्डर काढा", sentHint: "व्हॉट्सॲपमध्ये तुमची ऑर्डर उघडली आहे. तिथे पाठवा दाबा, रेस्टॉरंट खात्री करेल.",
    minOrderMsg: "किमान ऑर्डर", closedOrderMsg: "रेस्टॉरंट सध्या बंद आहे आणि ऑर्डर घेत नाही.",
    errName: "कृपया तुमचे नाव लिहा.", errTable: "कृपया टेबल नंबर लिहा.", errAddress: "कृपया पूर्ण डिलिव्हरी पत्ता लिहा.",
    emptyCart: "तुमची ऑर्डर रिकामी आहे.", payAtRestaurant: "ऑनलाइन पेमेंट नाही. रेस्टॉरंटमध्ये किंवा डिलिव्हरीवेळी पैसे द्या.", inCart: "ऑर्डरमध्ये", done: "ठीक आहे",
    search: "पदार्थ शोधा…", all: "सर्व", veg: "शाकाहारी", nonveg: "मांसाहारी", egg: "अंडी", soldOut: "संपले",
    bestseller: "बेस्टसेलर", chefSpecial: "शेफ स्पेशल", todaysSpecial: "आजचे स्पेशल", spicy: "तिखट",
    call: "कॉल करा", whatsapp: "व्हॉट्सॲप", directions: "दिशा", open: "उघडे", closed: "बंद", hours: "वेळ",
    noResults: "कोणताही पदार्थ सापडला नाही.", about: "माहिती", poweredBy: "द्वारे संचालित", table: "टेबल",
    language: "भाषा", items: "पदार्थ", unavailableTitle: "मेनू तात्पुरता उपलब्ध नाही",
    unavailableBody: "हा मेनू सध्या उपलब्ध नाही. कृपया कर्मचाऱ्यांशी संपर्क साधा.", closedToday: "आज बंद", menu: "मेनू", pureVeg: "शुद्ध शाकाहारी", more: "अधिक", dishes: "पदार्थ", browseMenu: "मेनू पहा", categories: "श्रेणी", whoLabel: "रूम नं. / टेबल नं. / नाव", instructions: "सूचना / नोट्स", errWho: "कृपया रूम नं., टेबल नं. किंवा नाव लिहा.",
  },
} as const;

export type UiKey = keyof (typeof UI)["en"];
export function ui(lang: LangCode, key: UiKey): string {
  return UI[lang]?.[key] ?? UI.en[key];
}
