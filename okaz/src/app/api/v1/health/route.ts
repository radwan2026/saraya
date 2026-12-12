import { NextResponse } from "next/server";
import { pool } from "@/server/db";
export const dynamic = "force-dynamic";
/** Liveness + DB check for load balancers / uptime monitors. */
export async function GET() {
  try { await pool.query("select 1"); return NextResponse.json({ status: "ok" }); }
  catch { return NextResponse.json({ status: "db_unavailable" }, { status: 503 }); }
}
