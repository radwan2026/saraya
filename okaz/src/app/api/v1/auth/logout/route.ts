import { NextResponse } from "next/server";
import { destroySession } from "@/server/auth/session";
export const dynamic = "force-dynamic";
/** POST — revokes the current session (cookie or bearer token). */
export async function POST() {
  await destroySession();
  return NextResponse.json({ data: { ok: true } });
}
