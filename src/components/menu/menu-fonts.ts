import { Inter, Lora, Playfair_Display, Poppins } from "next/font/google";

export const fontModern = Inter({ subsets: ["latin"], display: "swap", variable: "--mf-modern" });
export const fontElegant = Playfair_Display({ subsets: ["latin"], display: "swap", weight: ["500", "700"], variable: "--mf-elegant" });
export const fontFriendly = Poppins({ subsets: ["latin"], display: "swap", weight: ["400", "500", "600"], variable: "--mf-friendly" });
export const fontClassic = Lora({ subsets: ["latin"], display: "swap", weight: ["400", "600"], variable: "--mf-classic" });

export const menuFontVars = [fontModern, fontElegant, fontFriendly, fontClassic].map((f) => f.variable).join(" ");
