import { api, must } from "@/server/api";
import { listGroups, listProposals, suggestionsFor } from "@/server/services/circles";
export const dynamic = "force-dynamic";
/** GET → { groups, proposals, suggestions } for the signed-in user. */
export async function GET() {
  return api(async (q, a) => {
    const actor = must(a);
    return { groups: await listGroups(q, actor), proposals: await listProposals(q, actor), suggestions: await suggestionsFor(q, actor) };
  });
}
