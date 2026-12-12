/**
 * One-time: creates the owner + app roles and the database.
 * Requires DATABASE_SUPERUSER_URL. Safe to re-run.
 */
import "dotenv/config";
import { Client } from "pg";

function parse(url: string) {
  const u = new URL(url);
  return { user: decodeURIComponent(u.username), db: u.pathname.slice(1) };
}

async function main() {
  const su = process.env.DATABASE_SUPERUSER_URL;
  const appUrl = process.env.DATABASE_URL;
  const ownerUrl = process.env.DATABASE_ADMIN_URL;
  if (!su || !appUrl || !ownerUrl) throw new Error("DATABASE_SUPERUSER_URL, DATABASE_URL and DATABASE_ADMIN_URL are required");
  const app = parse(appUrl);
  const owner = parse(ownerUrl);
  const appPw = new URL(appUrl).password || process.env.DB_APP_PASSWORD || "";
  const ownerPw = new URL(ownerUrl).password || process.env.DB_OWNER_PASSWORD || "";
  const ident = (s: string) => '"' + s.replace(/"/g, '""') + '"';
  const lit = (s: string) => "'" + s.replace(/'/g, "''") + "'";

  const c = new Client({ connectionString: su });
  await c.connect();
  for (const [role, pw] of [[owner.user, ownerPw], [app.user, appPw]] as const) {
    const exists = await c.query("select 1 from pg_roles where rolname = $1", [role]);
    const pwSql = pw ? ` password ${lit(pw)}` : "";
    if (!exists.rowCount) await c.query(`create role ${ident(role)} login nosuperuser nobypassrls${pwSql}`);
    else if (pw) await c.query(`alter role ${ident(role)} with login nobypassrls password ${lit(pw)}`);
  }
  for (const db of new Set([owner.db, process.env.TEST_DATABASE_NAME || ""])) {
    if (!db) continue;
    const r = await c.query("select 1 from pg_database where datname = $1", [db]);
    if (!r.rowCount) await c.query(`create database ${ident(db)} owner ${ident(owner.user)}`);
    console.log(`✓ database ${db}`);
  }
  await c.end();
  console.log(`✓ roles ${owner.user} (owner) and ${app.user} (app, RLS enforced)`);
}
main().catch((e) => { console.error(e); process.exit(1); });
