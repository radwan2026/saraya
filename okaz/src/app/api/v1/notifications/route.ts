import { api, body, must } from "@/server/api";
import { listNotifications, markNotificationsRead } from "@/server/services/notifications";
export const dynamic = "force-dynamic";
export async function GET() {
  return api((q, a) => listNotifications(q, must(a).id));
}
/** POST { id? } — mark one (or all) notifications read. */
export async function POST(req: Request) {
  const b = await body(req);
  return api(async (q, a) => { await markNotificationsRead(q, must(a).id, b.id ? String(b.id) : undefined); return { ok: true }; });
}
