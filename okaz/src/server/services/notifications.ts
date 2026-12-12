import type { Q } from "../db";
import { sendPush } from "../integrations/push";

export type NotifyInput = { type: string; title: string; body?: string; link?: string; data?: Record<string, unknown> };

/** Insert in-app notifications and fan out a realtime event (delivered on commit). */
export async function notify(q: Q, userIds: string | string[], n: NotifyInput) {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])].filter(Boolean);
  if (!ids.length) return;
  await q.elevated(async () => {
    for (const uid of ids) {
      await q.exec(
        `insert into notifications(user_id, type, title, body, link, data) values ($1,$2,$3,$4,$5,$6)`,
        [uid, n.type, n.title, n.body ?? null, n.link ?? null, JSON.stringify(n.data ?? {})],
      );
    }
  });
  await emit(q, { kind: "notification", userIds: ids });
  for (const uid of ids) void sendPush(uid, n).catch(() => {});
}

/** Realtime fan-out via Postgres LISTEN/NOTIFY → SSE (/api/v1/stream). */
export async function emit(q: Q, payload: { kind: string; userIds: string[]; conversationId?: string }) {
  await q.exec(`select pg_notify('okaz_events', $1)`, [JSON.stringify(payload)]);
}

export async function notifyStaff(q: Q, permission: string, n: NotifyInput) {
  const staff = await q.many<{ user_id: string }>(
    `select distinct ur.user_id from user_roles ur join roles r on r.id = ur.role_id
      left join role_permissions rp on rp.role_id = r.id left join permissions p on p.id = rp.permission_id
      where r.code = 'super_admin' or p.code = $1`,
    [permission],
  );
  await notify(q, staff.map((s) => s.user_id), n);
}

export async function listNotifications(q: Q, userId: string, limit = 50) {
  return q.many<{ id: string; type: string; title: string; body: string | null; link: string | null; read_at: Date | null; created_at: Date }>(
    `select id, type, title, body, link, read_at, created_at from notifications where user_id = $1 order by created_at desc limit $2`,
    [userId, limit],
  );
}

export async function unreadCounts(q: Q, userId: string) {
  return (await q.one<{ notifications: number; messages: number; offers: number }>(
    `select (select count(*) from notifications where user_id = $1 and read_at is null)::int as notifications,
            (select count(*) from messages m join conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = $1
              where m.sender_id <> $1 and m.deleted_at is null and (cm.last_read_at is null or m.created_at > cm.last_read_at))::int as messages,
            (select count(*) from exchange_offers where to_user_id = $1 and status = 'pending' and expires_at > now())::int as offers`,
    [userId],
  ))!;
}

export async function markNotificationsRead(q: Q, userId: string, id?: string) {
  if (id) await q.exec(`update notifications set read_at = now() where id = $1 and user_id = $2 and read_at is null`, [id, userId]);
  else await q.exec(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [userId]);
}
