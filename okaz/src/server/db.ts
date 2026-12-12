import "server-only";
import { Pool, type PoolClient } from "pg";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Database access. Every unit of work runs in a transaction whose
 * session variables drive Row Level Security (see db/migrations/002_rls.sql).
 */
const g = globalThis as unknown as { __okazPool?: Pool };
export const pool: Pool =
  g.__okazPool ??
  (g.__okazPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DB_POOL_MAX || 10),
    idleTimeoutMillis: 30_000,
  }));

export type Ctx = { userId: string | null; staff?: boolean; system?: boolean };

export interface Q {
  many<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string, params?: unknown[]): Promise<number>;
  /** Run fn with app.is_system=on (trusted fan-out after service-level authorisation). */
  elevated<T>(fn: () => Promise<T>): Promise<T>;
  ctx: Ctx;
}

const als = new AsyncLocalStorage<Q>();

function makeQ(client: PoolClient, ctx: Ctx): Q {
  let systemDepth = 0;
  // A transaction owns one connection: serialise queries so Promise.all() in callers is safe.
  let chain: Promise<unknown> = Promise.resolve();
  const run = (sql: string, params?: unknown[]) => {
    const p = chain.then(() => client.query(sql, params as unknown[]));
    chain = p.catch(() => {});
    return p;
  };
  const q: Q = {
    ctx,
    async many(sql, params) {
      return (await run(sql, params)).rows;
    },
    async one(sql, params) {
      return (await run(sql, params)).rows[0] ?? null;
    },
    async exec(sql, params) {
      return (await run(sql, params)).rowCount ?? 0;
    },
    async elevated(fn) {
      if (systemDepth++ === 0 && !ctx.system) await run("select set_config('app.is_system','on',true)");
      try {
        return await fn();
      } finally {
        if (--systemDepth === 0 && !ctx.system) await run("select set_config('app.is_system','',true)");
      }
    },
  };
  return q;
}

/** Run fn in a transaction scoped to ctx. Nested calls reuse the outer transaction. */
export async function tx<T>(ctx: Ctx, fn: (q: Q) => Promise<T>): Promise<T> {
  const outer = als.getStore();
  if (outer) {
    if (ctx.system && !outer.ctx.system) return outer.elevated(() => fn(outer));
    return fn(outer);
  }
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      "select set_config('app.user_id',$1,true), set_config('app.is_staff',$2,true), set_config('app.is_system',$3,true)",
      [ctx.userId ?? "", ctx.staff ? "on" : "", ctx.system ? "on" : ""],
    );
    const q = makeQ(client, ctx);
    const result = await als.run(q, () => fn(q));
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export const system = <T>(fn: (q: Q) => Promise<T>) => tx({ userId: null, system: true }, fn);
export const guest = <T>(fn: (q: Q) => Promise<T>) => tx({ userId: null }, fn);
