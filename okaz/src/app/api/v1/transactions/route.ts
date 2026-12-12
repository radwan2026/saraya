import { api, must } from "@/server/api";
import { listTransactions } from "@/server/services/transactions";
export const dynamic = "force-dynamic";
/** GET ?filter=active|completed|all */
export async function GET(req: Request) {
  const f = new URL(req.url).searchParams.get("filter");
  return api((q, a) => listTransactions(q, must(a), (["active", "completed"].includes(f ?? "") ? f : "all") as "all"));
}
