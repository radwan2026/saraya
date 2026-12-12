import { requireUser, load } from "@/server/web";
import { getTransaction } from "@/server/services/transactions";
import { listCities } from "@/server/services/taxonomy";
import { TxView } from "@/components/tx/TxView";

export const metadata = { title: "عملية تبادل" };

export default async function TxPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireUser();
  const { id } = await params;
  const d = await load(async (q) => {
    const t = await getTransaction(q, actor, id);
    if (!t.parties.some((p) => p.user_id === actor.id)) throw new (await import("@/server/errors")).AppError("NOT_FOUND", "");
    const conv = t.group_id ? await q.one<{ id: string }>(`select id from conversations where group_id = $1`, [t.group_id]) : null;
    return { t, cities: await listCities(q), conv: conv?.id ?? null };
  });
  return <TxView t={d.t} me={actor.id} cities={d.cities} conversationId={d.conv} />;
}
