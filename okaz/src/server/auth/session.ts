import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { system, type Q } from "../db";
import { hmac, randomToken } from "../lib/crypto";
import { loadActor, type Actor } from "./actor";

export const SESSION_COOKIE = "okaz_session";
const SESSION_DAYS = 30;

export async function createSession(q: Q, userId: string, meta: { ip?: string | null; userAgent?: string | null }) {
  const token = randomToken();
  await q.elevated(() =>
    q.exec(
      `insert into sessions(user_id, token_hash, ip, user_agent, expires_at) values ($1,$2,$3,$4, now() + ($5 || ' days')::interval)`,
      [userId, hmac(token), meta.ip ?? null, (meta.userAgent ?? "").slice(0, 300), String(SESSION_DAYS)],
    ),
  );
  return { token, maxAge: SESSION_DAYS * 86400 };
}

export async function setSessionCookie(token: string, maxAge: number) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge,
  });
}

export async function resolveToken(token: string): Promise<Actor | null> {
  return system(async (q) => {
    const s = await q.one<{ user_id: string; last_used_at: Date }>(
      `select user_id, last_used_at from sessions where token_hash = $1 and revoked_at is null and expires_at > now()`,
      [hmac(token)],
    );
    if (!s) return null;
    if (Date.now() - new Date(s.last_used_at).getTime() > 5 * 60_000) {
      await q.exec(`update sessions set last_used_at = now() where token_hash = $1`, [hmac(token)]);
      await q.exec(`update users set last_seen_at = now() where id = $1`, [s.user_id]);
    }
    return loadActor(q, s.user_id);
  });
}

async function readToken(): Promise<string | null> {
  const h = await headers();
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim() || null;
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/** Current actor for this request (memoised per request). */
export const getActor = cache(async (): Promise<Actor | null> => {
  const token = await readToken();
  if (!token) return null;
  return resolveToken(token);
});

export async function destroySession() {
  const token = await readToken();
  if (token) await system((q) => q.exec(`update sessions set revoked_at = now() where token_hash = $1`, [hmac(token)]));
  (await cookies()).delete(SESSION_COOKIE);
}

export async function requestMeta() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null,
    userAgent: h.get("user-agent"),
  };
}
