import { Client } from "pg";
import fs from "node:fs";
import path from "node:path";

const DIR = path.join(__dirname, "..", "..", "db", "migrations");

export async function runMigrations(opts: { adminUrl: string; appRole: string; reset?: boolean; quiet?: boolean }) {
  if (!opts.adminUrl) throw new Error("DATABASE_ADMIN_URL missing");
  if (opts.reset && process.env.NODE_ENV === "production") throw new Error("Refusing to reset in production");
  const log = (m: string) => !opts.quiet && console.log(m);
  const c = new Client({ connectionString: opts.adminUrl });
  await c.connect();
  try {
    if (opts.reset) {
      await c.query("drop schema public cascade; create schema public;");
      log("⚠ schema reset");
    }
    await c.query(`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
    const done = new Set((await c.query("select name from schema_migrations")).rows.map((r) => r.name));
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
    for (const f of files) {
      if (done.has(f)) continue;
      const sql = fs.readFileSync(path.join(DIR, f), "utf8");
      await c.query("begin");
      try {
        await c.query(sql);
        await c.query("insert into schema_migrations(name) values ($1)", [f]);
        await c.query("commit");
        log(`✓ ${f}`);
      } catch (e) {
        await c.query("rollback");
        throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
      }
    }
    // Least-privilege grants for the runtime role. Append-only tables get no UPDATE/DELETE.
    const role = '"' + opts.appRole.replace(/"/g, '""') + '"';
    await c.query(`
      grant usage on schema public to ${role};
      grant select, insert, update, delete on all tables in schema public to ${role};
      grant usage, select on all sequences in schema public to ${role};
      revoke update, delete on audit_logs, transaction_events from ${role};
      revoke all on schema_migrations from ${role};
    `);
    log(`✓ grants for ${opts.appRole}`);
  } finally {
    await c.end();
  }
}
