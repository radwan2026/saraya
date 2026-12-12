import { runMigrations } from "../scripts/lib/migrator";
import { seed } from "../scripts/seed";
import { system, tx, type Q } from "@/server/db";
import { loadActor, ctxOf, type Actor } from "@/server/auth/actor";

/** Drop + migrate + seed the test database (demo dataset). */
export async function resetDb() {
  await runMigrations({ adminUrl: process.env.DATABASE_ADMIN_URL!, appRole: new URL(process.env.DATABASE_URL!).username, reset: true, quiet: true });
  const log = console.log; console.log = () => {};
  try { await seed(); } finally { console.log = log; }
}

export const PHONES = {
  super: "+218910000001", admin: "+218910000002", ahmed: "+218911111111", sara: "+218922222222", khaled: "+218913333333",
  merchant: "+218914444444", company: "+218925555555", staff: "+218916666666", huda: "+218917777777", omar: "+218918888888",
} as const;

export async function actor(name: keyof typeof PHONES): Promise<Actor> {
  return system(async (q) => {
    const u = await q.one<{ id: string }>(`select id from users where phone = $1`, [PHONES[name]]);
    if (!u) throw new Error(`no user ${name}`);
    return (await loadActor(q, u.id))!;
  });
}

/** Run as a given user with RLS enforced (the runtime role, exactly like a request). */
export const as = <T>(a: Actor, fn: (q: Q) => Promise<T>) => tx(ctxOf(a), fn);

export async function productId(title: string) {
  return system(async (q) => (await q.one<{ id: string }>(`select id from products where title = $1`, [title]))!.id);
}

export async function code(p: Promise<unknown>): Promise<string> {
  try { await p; return "OK"; } catch (e) { return (e as { code?: string }).code ?? (e as Error).message; }
}
