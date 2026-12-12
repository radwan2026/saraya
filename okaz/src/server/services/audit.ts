import type { Q } from "../db";
import type { Actor } from "../auth/actor";

export async function audit(q: Q, actor: Actor | null, action: string, targetType: string | null, targetId: string | null, data: Record<string, unknown> = {}) {
  await q.elevated(() =>
    q.exec(`insert into audit_logs(actor_id, action, target_type, target_id, data) values ($1,$2,$3,$4,$5)`, [
      actor?.id ?? null, action, targetType, targetId, JSON.stringify(data),
    ]),
  );
}
