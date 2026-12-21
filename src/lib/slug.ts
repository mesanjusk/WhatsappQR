export const RESERVED_SLUGS = new Set([
  "admin", "dashboard", "login", "logout", "api", "setup", "forgot-password", "reset-password", "accept-invite",
  "_next", "static", "public", "assets", "images", "img", "favicon.ico", "robots.txt", "sitemap.xml", "manifest.json",
  "health", "about", "contact", "pricing", "privacy", "terms", "support", "help", "menu", "qr", "app", "www", "mail",
  "account", "settings", "register", "signup", "signin", "auth", "media", "demo", "new", "edit", "sk", "skdigital",
]);

export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 && slug.length <= 60 && !RESERVED_SLUGS.has(slug);
}

export function tableCodeFrom(label: string): string {
  return slugify(label).replace(/-/g, "").slice(0, 20) || "table";
}
