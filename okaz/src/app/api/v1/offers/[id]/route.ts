import { api, body, must } from "@/server/api";
import { getOffer, offerChain, respondToOffer, counterOffer } from "@/server/services/offers";
import { invalid } from "@/server/errors";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(async (q, a) => ({ offer: await getOffer(q, must(a), id), chain: await offerChain(q, id) }));
}
/** POST { action: "accept" | "reject" | "withdraw", reason? } or { action: "counter", offeredProductIds, cashDifference, cashDirection, message } */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await body(req);
  return api(async (q, a) => {
    const actor = must(a);
    if (b.action === "counter") return { id: await counterOffer(q, actor, id, b) };
    if (!["accept", "reject", "withdraw"].includes(String(b.action))) throw invalid("action غير صالح");
    return { result: await respondToOffer(q, actor, id, b.action as "accept", b.reason ? String(b.reason) : undefined) };
  });
}
