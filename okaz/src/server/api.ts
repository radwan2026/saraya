import "server-only";
import { NextResponse } from "next/server";
import { tx, type Q } from "./db";
import { AppError, unauthorized } from "./errors";
import { getActor } from "./auth/session";
import { ctxOf, requireActor, type Actor } from "./auth/actor";
import { rateLimit } from "./ratelimit";
import { reportError } from "./integrations/observability";

type Handler<T> = (q: Q, actor: Actor | null) => Promise<T>;

/** REST wrapper: JSON envelope, auth, per-user rate limit, consistent error format. */
export async function api<T>(fn: Handler<T>, opts: { auth?: boolean; status?: number } = { auth: true }) {
  try {
    const actor = await getActor();
    if (opts.auth !== false) requireActor(actor);
    const key = actor ? `api:${actor.id}` : "api:guest";
    if (!rateLimit(key, actor ? 300 : 120, 60_000).ok) throw new AppError("RATE_LIMITED", "Too many requests");
    const data = await tx(ctxOf(actor), (q) => fn(q, actor));
    return NextResponse.json({ data }, { status: opts.status ?? 200 });
  } catch (e) {
    if (e instanceof AppError) return NextResponse.json({ error: { code: e.code, message: e.message, fields: e.fields } }, { status: e.status });
    reportError(e);
    return NextResponse.json({ error: { code: "INTERNAL", message: "Internal error" } }, { status: 500 });
  }
}

export const must = (a: Actor | null) => { if (!a) throw unauthorized(); return a; };
export async function body(req: Request): Promise<Record<string, unknown>> {
  try { return (await req.json()) as Record<string, unknown>; } catch { throw new AppError("VALIDATION", "Invalid JSON body"); }
}
