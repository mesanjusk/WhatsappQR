import { NextResponse } from "next/server";
import { pingDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let db = false;
  try {
    db = await pingDb();
  } catch (e) {
    console.error("[health] database check failed", e);
  }
  return NextResponse.json(
    { status: db ? "ok" : "degraded", database: db ? "connected" : "unreachable", latencyMs: Date.now() - started, time: new Date().toISOString() },
    { status: db ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
