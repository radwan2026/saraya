import { api, body, must } from "@/server/api";
import { getGroup, respondToCircle } from "@/server/services/circles";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api((q, a) => getGroup(q, must(a), id));
}
/** POST { accept: boolean } — accept or decline your part in the circle. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await body(req);
  return api(async (q, a) => { await respondToCircle(q, must(a), id, b.accept === true); return getGroup(q, must(a), id); });
}
