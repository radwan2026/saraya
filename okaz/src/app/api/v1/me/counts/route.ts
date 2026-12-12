import { NextResponse } from "next/server";
import { getActor } from "@/server/auth/session";
import { tx } from "@/server/db";
import { ctxOf } from "@/server/auth/actor";
import { unreadCounts } from "@/server/services/notifications";

export const dynamic = "force-dynamic";
export async function GET() {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ messages: 0, notifications: 0, offers: 0 }, { status: 401 });
  return NextResponse.json(await tx(ctxOf(actor), (q) => unreadCounts(q, actor.id)));
}
