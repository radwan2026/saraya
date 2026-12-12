import { api, must } from "@/server/api";
import { unreadCounts } from "@/server/services/notifications";
export const dynamic = "force-dynamic";
export async function GET() {
  return api(async (q, a) => {
    const me = must(a);
    return { id: me.id, phone: me.phone, displayName: me.displayName, avatarUrl: me.avatarUrl, accountType: me.accountType,
      phoneVerified: me.phoneVerified, isDemo: me.isDemo, roles: me.roles, permissions: me.permissions, counts: await unreadCounts(q, me.id) };
  });
}
