import { api, body, must } from "@/server/api";
import { getConversation, getMessages, sendMessage } from "@/server/services/messages";

export const dynamic = "force-dynamic";

/** GET messages (members only, enforced by service + RLS). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const after = new URL(req.url).searchParams.get("after") ?? undefined;
  return api(async (q, a) => {
    const c = await getConversation(q, must(a), id);
    const messages = (await getMessages(q, must(a), id, after)).map((m) => ({ ...m, created_at: new Date(m.created_at).toISOString() }));
    return { messages, othersRead: Object.fromEntries(c.others.map((o) => [o.user_id, o.last_read_at ? new Date(o.last_read_at).toISOString() : null])) };
  });
}

/** POST { body } — send a text message. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await body(req);
  return api(async (q, a) => ({ id: await sendMessage(q, must(a), id, String(b.body ?? "")) }), { status: 201 });
}
