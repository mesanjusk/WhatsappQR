import type { ThemeSettings } from "./types";

export const THEME_PRESETS: { id: string; name: string; description: string; theme: ThemeSettings }[] = [
  {
    id: "saffron-classic",
    name: "Saffron Classic",
    description: "Printed-menu feel with warm saffron accents",
    theme: {
      preset: "saffron-classic", layout: "classic", primaryColor: "#C2410C", secondaryColor: "#FDBA74",
      backgroundColor: "#FFFBF5", textColor: "#1C1917", fontStyle: "elegant", headerStyle: "centered",
      showImages: false, showDescriptions: true, footerText: "Thank you for dining with us!", mode: "light",
    },
  },
  {
    id: "fresh-cards",
    name: "Fresh Cards",
    description: "Modern photograph-based cards",
    theme: {
      preset: "fresh-cards", layout: "cards", primaryColor: "#059669", secondaryColor: "#A7F3D0",
      backgroundColor: "#F8FAFC", textColor: "#0F172A", fontStyle: "modern", headerStyle: "cover",
      showImages: true, showDescriptions: true, footerText: "", mode: "light",
    },
  },
  {
    id: "minimal-mono",
    name: "Minimal List",
    description: "Clean, fast, text-first list",
    theme: {
      preset: "minimal-mono", layout: "minimal", primaryColor: "#111827", secondaryColor: "#E5E7EB",
      backgroundColor: "#FFFFFF", textColor: "#111827", fontStyle: "modern", headerStyle: "compact",
      showImages: false, showDescriptions: false, footerText: "", mode: "light",
    },
  },
  {
    id: "royal-dark",
    name: "Royal Dark",
    description: "Premium dark theme with gold highlights",
    theme: {
      preset: "royal-dark", layout: "dark", primaryColor: "#D4A373", secondaryColor: "#3F3F46",
      backgroundColor: "#0C0A09", textColor: "#F5F5F4", fontStyle: "elegant", headerStyle: "cover",
      showImages: true, showDescriptions: true, footerText: "", mode: "dark",
    },
  },
  {
    id: "traditional-thali",
    name: "Traditional Indian",
    description: "Festive maroon and turmeric, rangoli borders",
    theme: {
      preset: "traditional-thali", layout: "traditional", primaryColor: "#9F1239", secondaryColor: "#FACC15",
      backgroundColor: "#FFF7ED", textColor: "#3B0712", fontStyle: "classic", headerStyle: "centered",
      showImages: true, showDescriptions: true, footerText: "अतिथि देवो भव", mode: "light",
    },
  },
  {
    id: "cafe-latte",
    name: "Café Latte",
    description: "Soft coffee tones for cafés and bakeries",
    theme: {
      preset: "cafe-latte", layout: "cards", primaryColor: "#7C4A2D", secondaryColor: "#E7D7C9",
      backgroundColor: "#FAF6F2", textColor: "#2B1B12", fontStyle: "friendly", headerStyle: "compact",
      showImages: true, showDescriptions: true, footerText: "", mode: "light",
    },
  },
];

export const DEFAULT_THEME: ThemeSettings = THEME_PRESETS[1].theme;

export function themeOrDefault(t: Partial<ThemeSettings> | null | undefined): ThemeSettings {
  return { ...DEFAULT_THEME, ...(t ?? {}) } as ThemeSettings;
}
