import { AppError } from "./errors";

/**
 * Sliding-window limiter (in-process). For multi-instance production deploys
 * swap the store for Redis — the interface stays the same.
 */
const hits = new Map<string, number[]>();

export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= limit) {
    hits.set(key, arr);
    return { ok: false, retryAfterMs: windowMs - (now - arr[0]) };
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 50_000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 3_600_000) hits.delete(k);
  return { ok: true, retryAfterMs: 0 };
}

export function enforceRateLimit(key: string, limit: number, windowMs: number, message = "طلبات كثيرة، يرجى المحاولة بعد قليل") {
  const r = rateLimit(key, limit, windowMs);
  if (!r.ok) throw new AppError("RATE_LIMITED", message);
}

export function resetRateLimits() { hits.clear(); }
