import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { revalidatePath } from "next/cache";
import { tx, type Q } from "./db";
import { AppError } from "./errors";
import { getActor } from "./auth/session";
import { ctxOf, requireActor, type Actor } from "./auth/actor";
import { reportError } from "./integrations/observability";
import type { ActionState } from "@/components/ui/client";

/** Load page data in a transaction scoped to the current user; maps errors to 404/login. */
export async function load<T>(fn: (q: Q, actor: Actor | null) => Promise<T>): Promise<T> {
  const actor = await getActor();
  try {
    return await tx(ctxOf(actor), (q) => fn(q, actor));
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) {
      if (e.code === "NOT_FOUND" || e.code === "FORBIDDEN") notFound();
      if (e.code === "UNAUTHORIZED") redirect(`/login?next=${encodeURIComponent(await currentPath())}`);
    }
    throw e;
  }
}

async function currentPath() {
  const h = await headers();
  return h.get("x-okaz-path") || "/";
}

/** For pages that need a signed-in user. */
export async function requireUser(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect(`/login?next=${encodeURIComponent(await currentPath())}`);
  if (actor.status !== "active") redirect("/account-suspended");
  return actor;
}

export async function flash(text: string, kind: "success" | "error" = "success") {
  (await cookies()).set("okaz_flash", JSON.stringify({ t: text, k: kind }), { path: "/", maxAge: 30, sameSite: "lax", httpOnly: false });
}

/**
 * Run a server action body. Maps AppError → form state, flashes success, revalidates and redirects.
 * Next.js server actions already enforce same-origin (Origin/Host check) — CSRF protection.
 */
export async function act(
  fn: (q: Q, actor: Actor) => Promise<unknown>,
  opts: { success?: string; redirectTo?: string | ((r: unknown) => string); revalidate?: string[]; guest?: boolean } = {},
): Promise<ActionState> {
  let result: unknown;
  try {
    const actor = await getActor();
    const a = opts.guest ? (actor as Actor) : requireActor(actor);
    result = await tx(ctxOf(actor), (q) => fn(q, a));
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) return { error: e.message, fields: e.fields };
    reportError(e);
    return { error: "حدث خطأ غير متوقع. حاول مرة أخرى." };
  }
  for (const p of opts.revalidate ?? []) revalidatePath(p);
  if (opts.success) await flash(opts.success);
  if (opts.redirectTo) redirect(typeof opts.redirectTo === "function" ? opts.redirectTo(result) : opts.redirectTo);
  return { ok: true, message: opts.success };
}

export const fd = (form: FormData) => Object.fromEntries([...form.keys()].map((k) => [k, form.getAll(k).length > 1 ? form.getAll(k) : form.get(k)]));
export const str = (form: FormData, k: string) => String(form.get(k) ?? "");
