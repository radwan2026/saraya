import { api, must } from "@/server/api";
import { listConversations } from "@/server/services/messages";
export const dynamic = "force-dynamic";
export async function GET() {
  return api((q, a) => listConversations(q, must(a)));
}
