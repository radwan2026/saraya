import { api, body, must } from "@/server/api";
import { getTransaction, proposeSchedule, agreeSchedule, confirmDelivery, cancelTransaction, disputeTransaction } from "@/server/services/transactions";
import { invalid, notFound } from "@/server/errors";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(async (q, a) => {
    const actor = must(a);
    const t = await getTransaction(q, actor, id);
    if (!t.parties.some((p) => p.user_id === actor.id) && !actor.permissions.includes("transactions.manage")) throw notFound();
    return t;
  });
}
/** POST { action: "schedule", scheduledAt, place, cityId? } | { action: "agree" | "confirm" } | { action: "cancel" | "dispute", reason } */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await body(req);
  return api(async (q, a) => {
    const actor = must(a);
    switch (b.action) {
      case "schedule": await proposeSchedule(q, actor, id, b); break;
      case "agree": await agreeSchedule(q, actor, id); break;
      case "confirm": await confirmDelivery(q, actor, id); break;
      case "cancel": await cancelTransaction(q, actor, id, String(b.reason ?? "")); break;
      case "dispute": await disputeTransaction(q, actor, id, String(b.reason ?? "")); break;
      default: throw invalid("action غير صالح");
    }
    return getTransaction(q, actor, id);
  });
}
