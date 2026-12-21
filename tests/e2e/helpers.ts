import { expect, request, type APIRequestContext, type Page } from "@playwright/test";
import { MongoClient } from "mongodb";
import { E2E_ENV } from "../../playwright.config";

export const BASE = E2E_ENV.APP_URL;
export const ADMIN = { name: "Platform Admin", email: "admin@e2e.test", password: "AdminPass12345" };
export const OWNER_A = { email: "owner.a@e2e.test", password: "OwnerAPass123" };
export const OWNER_B = { email: "owner.b@e2e.test", password: "OwnerBPass123" };

export async function db() {
  const client = await new MongoClient(E2E_ENV.MONGODB_URI).connect();
  return { client, db: client.db(E2E_ENV.MONGODB_DB) };
}

/** API client with its own cookie jar, signed in as the given user. */
let ipCounter = 10;
/** A distinct client IP per context so the per-IP login rate limit is not shared across the whole suite. */
export const fakeIp = () => `10.0.0.${ipCounter++ % 250}`;

export async function apiAs(email: string, password: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { "x-forwarded-for": fakeIp() } });
  const res = await ctx.post("/api/auth/login", { data: { email, password } });
  expect(res.status(), await res.text()).toBe(200);
  return ctx;
}

export async function anon() {
  return request.newContext({ baseURL: BASE });
}

export async function uiLogin(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const response = page.waitForResponse((r) => r.url().endsWith("/api/auth/login"));
  await page.getByRole("button", { name: "Sign in" }).click();
  if ((await response).ok()) await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

export async function json<T = Record<string, unknown>>(res: { status(): number; json(): Promise<unknown>; text(): Promise<string> }, status = 200): Promise<T> {
  if (res.status() !== status) throw new Error(`Expected ${status}, got ${res.status()}: ${await res.text()}`);
  return (await res.json()) as T;
}

/** Read-modify-write of the restaurant profile (the profile endpoint takes the full profile). */
export async function updateProfile(api: APIRequestContext, patch: Record<string, unknown>) {
  const { restaurant } = await json<{ restaurant: Record<string, unknown> }>(await api.get("/api/dashboard/profile"));
  const keep = ["name", "ownerName", "type", "mobile", "whatsapp", "email", "address", "city", "state", "pincode", "mapsUrl", "description", "hours", "logo", "cover", "languages", "defaultLanguage"];
  const data = Object.fromEntries(keep.filter((k) => k in restaurant).map((k) => [k, restaurant[k]]));
  return api.put("/api/dashboard/profile", { data: { ...data, ...patch } });
}
