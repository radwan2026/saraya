import { api, body, must } from "@/server/api";
import { confirmPhone } from "@/server/services/auth";
export const dynamic = "force-dynamic";
/** POST { code } — verifies the signed-in user's phone. */
export async function POST(req: Request) {
  const b = await body(req);
  return api(async (q, a) => { await confirmPhone(q, must(a), String(b.code ?? "")); return { verified: true }; });
}
