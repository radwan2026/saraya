import "server-only";
import { Client } from "pg";
import { EventEmitter } from "node:events";

/**
 * One LISTEN connection per server process; fans out okaz_events to SSE streams.
 * For multi-instance deployments every instance listens independently — no extra broker needed.
 */
type Payload = { kind: string; userIds: string[]; conversationId?: string };
const g = globalThis as unknown as { __okazBus?: EventEmitter; __okazListen?: Promise<void> };
export const bus = g.__okazBus ?? (g.__okazBus = new EventEmitter().setMaxListeners(10_000));

export function ensureListener() {
  if (g.__okazListen) return g.__okazListen;
  g.__okazListen = (async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    c.on("notification", (n) => {
      try {
        const p = JSON.parse(n.payload ?? "{}") as Payload;
        for (const u of p.userIds ?? []) bus.emit(`user:${u}`, p);
      } catch { /* ignore malformed */ }
    });
    c.on("error", () => { g.__okazListen = undefined; });
    c.on("end", () => { g.__okazListen = undefined; });
    await c.connect();
    await c.query("listen okaz_events");
  })().catch((e) => { g.__okazListen = undefined; throw e; });
  return g.__okazListen;
}
