import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/dashboard", "/api", "/login", "/setup", "/accept-invite", "/reset-password", "/forgot-password"] }] };
}
