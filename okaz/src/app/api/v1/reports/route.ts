import { api, body, must } from "@/server/api";
import { createReport } from "@/server/services/reports";
export const dynamic = "force-dynamic";
/** POST { targetType, targetId, reason, details? } */
export async function POST(req: Request) {
  const b = await body(req);
  return api(async (q, a) => { await createReport(q, must(a), b); return { ok: true }; }, { status: 201 });
}
