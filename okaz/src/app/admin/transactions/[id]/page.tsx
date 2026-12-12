import { load } from "@/server/web";
import { getTransaction } from "@/server/services/transactions";
import { listCities } from "@/server/services/taxonomy";
import { TxView } from "@/components/tx/TxView";
import { requireStaffPerm } from "../../_lib";

export default async function AdminTxDetail({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaffPerm("transactions.manage");
  const { id } = await params;
  const d = await load(async (q) => ({ t: await getTransaction(q, actor, id), cities: await listCities(q) }));
  return <TxView t={d.t} me={actor.id} cities={d.cities} adminMode />;
}
