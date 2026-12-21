import "server-only";

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

/** Database name from the path of a MongoDB connection string ("mongodb+srv://u:p@host/MenuQR?x=y" -> "MenuQR"). */
export function dbNameFromUri(uri: string | undefined): string {
  const m = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?#]+)/.exec(uri ?? "");
  return m ? decodeURIComponent(m[1]) : "";
}

export const env = {
  get mongoUri() {
    return required("MONGODB_URI");
  },
  get mongoDb() {
    // MONGODB_DB wins; otherwise use the database named in the connection string; otherwise "skqrmenu".
    return process.env.MONGODB_DB?.trim() || dbNameFromUri(process.env.MONGODB_URI) || "skqrmenu";
  },
  get authSecret() {
    const s = required("AUTH_SECRET");
    if (process.env.NODE_ENV === "production" && s.length < 32) {
      throw new Error("AUTH_SECRET must be at least 32 characters in production");
    }
    return s;
  },
  get appUrl() {
    return (process.env.APP_URL || process.env.AUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
  },
  get setupToken() {
    return process.env.SETUP_TOKEN || "";
  },
  get cloudinary() {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) return null;
    return { cloudName, apiKey, apiSecret, folder: process.env.CLOUDINARY_FOLDER || "skqrmenu" };
  },
  get smtp() {
    const host = process.env.SMTP_HOST;
    if (!host) return null;
    return {
      host,
      port: Number(process.env.SMTP_PORT || 587),
      user: process.env.SMTP_USER || "",
      password: process.env.SMTP_PASSWORD || "",
      from: process.env.SMTP_FROM || "SK QR Menu <no-reply@sanjusk.in>",
    };
  },
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
};
