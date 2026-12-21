import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { HttpError } from "./errors";

type Handler<C> = (req: NextRequest, ctx: C) => Promise<Response | unknown>;

/**
 * Wraps a route handler: JSON responses, consistent error format, and an
 * Origin check on state-changing requests (defence-in-depth against CSRF on
 * top of SameSite=Lax cookies).
 */
export function route<C = { params: Promise<Record<string, string>> }>(handler: Handler<C>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) assertSameOrigin(req);
      const result = await handler(req, ctx);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: err.issues[0]?.message || "Invalid input", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  if (err && typeof err === "object" && "code" in err && (err as { code: number }).code === 11000) {
    return NextResponse.json({ error: "A record with the same unique value already exists" }, { status: 409 });
  }
  console.error("[api] unhandled error", err);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser clients (no ambient cookies via CSRF)
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw new HttpError(403, "Cross-origin request blocked");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(403, "Invalid origin");
  }
}

export async function body<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let data: unknown;
  try {
    data = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
  return schema.parse(data);
}

export function query(req: NextRequest) {
  return req.nextUrl.searchParams;
}

export function pageParams(req: NextRequest, maxLimit = 100) {
  const sp = req.nextUrl.searchParams;
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number(sp.get("limit")) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parses a partial update. Zod applies field defaults even under .partial(),
 * so only keys actually present in the request body are kept.
 */
export async function patchBody<T extends Record<string, unknown>>(req: NextRequest, schema: ZodType<T>): Promise<Partial<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be valid JSON");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new HttpError(400, "Invalid request body");
  const parsed = schema.parse(raw) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(raw)) if (k in parsed && parsed[k] !== undefined) out[k] = parsed[k];
  return out as Partial<T>;
}
