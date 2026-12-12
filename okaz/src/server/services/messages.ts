import { z } from "zod";
import type { Q } from "../db";
import type { Actor } from "../auth/actor";
import { AppError, forbidden, invalid, notFound } from "../errors";
import { rateLimit } from "../ratelimit";
import { getSettings } from "./settings";
import { emit, notify } from "./notifications";

export async function isBlockedBetween(q: Q, a: string, b: string) {
  // user_blocks RLS lets each side see rows that involve them
  return !!(await q.one(`select 1 from user_blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)`, [a, b]));
}

/** Find or open a 1:1 conversation, optionally anchored to a product/offer/transaction. */
export async function openConversation(q: Q, actor: Actor, args: { withUserId: string; productId?: string | null; offerId?: string | null; transactionId?: string | null }) {
  if (args.withUserId === actor.id) throw invalid("لا يمكنك مراسلة نفسك");
  const other = await q.one<{ status: string }>(`select status from users where id = $1 and deleted_at is null`, [args.withUserId]);
  if (!other) throw notFound("المستخدم غير موجود");
  if (await isBlockedBetween(q, actor.id, args.withUserId)) throw forbidden("لا يمكن التواصل مع هذا المستخدم");
  const existing = await q.one<{ id: string }>(
    `select c.id from conversations c
       join conversation_members a on a.conversation_id = c.id and a.user_id = $1
       join conversation_members b on b.conversation_id = c.id and b.user_id = $2
      where c.group_id is null and (select count(*) from conversation_members m where m.conversation_id = c.id) = 2
        and c.product_id is not distinct from $3 and c.transaction_id is not distinct from $4
      order by c.created_at desc limit 1`,
    [actor.id, args.withUserId, args.productId ?? null, args.transactionId ?? null]);
  if (existing) return existing.id;
  const c = (await q.one<{ id: string }>(
    `insert into conversations(product_id, offer_id, transaction_id, created_by) values ($1,$2,$3,$4) returning id`,
    [args.productId ?? null, args.offerId ?? null, args.transactionId ?? null, actor.id]))!;
  await q.exec(`insert into conversation_members(conversation_id, user_id) values ($1,$2),($1,$3)`, [c.id, actor.id, args.withUserId]);
  return c.id;
}

/** Group conversation for a circle/transaction (created in system context after authorisation). */
export async function openGroupConversation(q: Q, creatorId: string, userIds: string[], anchor: { groupId?: string; transactionId?: string }) {
  return q.elevated(async () => {
    const c = (await q.one<{ id: string }>(`insert into conversations(group_id, transaction_id, created_by) values ($1,$2,$3) returning id`,
      [anchor.groupId ?? null, anchor.transactionId ?? null, creatorId]))!;
    for (const u of new Set(userIds)) await q.exec(`insert into conversation_members(conversation_id, user_id) values ($1,$2)`, [c.id, u]);
    return c.id;
  });
}

export async function listConversations(q: Q, actor: Actor) {
  return q.many<{ id: string; product_id: string | null; product_title: string | null; group_id: string | null; last_message_at: Date | null;
    last_body: string | null; last_has_image: boolean; others: { id: string; name: string; avatar_url: string | null }[]; unread: number }>(
    `select c.id, c.product_id, p.title as product_title, c.group_id, c.last_message_at,
       lm.body as last_body, (lm.image_url is not null) as last_has_image,
       coalesce((select json_agg(json_build_object('id', up.user_id, 'name', up.display_name, 'avatar_url', up.avatar_url))
         from conversation_members om join user_profiles up on up.user_id = om.user_id
         where om.conversation_id = c.id and om.user_id <> $1), '[]') as others,
       (select count(*) from messages m where m.conversation_id = c.id and m.sender_id <> $1 and m.deleted_at is null
          and (me.last_read_at is null or m.created_at > me.last_read_at))::int as unread
     from conversations c
     join conversation_members me on me.conversation_id = c.id and me.user_id = $1
     left join products p on p.id = c.product_id
     left join lateral (select body, image_url from messages m where m.conversation_id = c.id and m.deleted_at is null order by created_at desc limit 1) lm on true
     order by coalesce(c.last_message_at, c.created_at) desc limit 100`, [actor.id]);
}

export type ChatMessage = { id: string; sender_id: string; body: string | null; image_url: string | null; created_at: Date; deleted: boolean };

export async function getConversation(q: Q, actor: Actor, id: string) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("المحادثة غير موجودة");
  // RLS returns nothing for non-members (staff only under an open report)
  const c = await q.one<{ id: string; product_id: string | null; product_title: string | null; group_id: string | null; transaction_id: string | null; offer_id: string | null }>(
    `select c.id, c.product_id, p.title as product_title, c.group_id, c.transaction_id, c.offer_id
       from conversations c left join products p on p.id = c.product_id where c.id = $1`, [id]);
  if (!c) throw notFound("المحادثة غير موجودة");
  const members = await q.many<{ user_id: string; name: string; avatar_url: string | null; last_read_at: Date | null }>(
    `select m.user_id, up.display_name as name, up.avatar_url, m.last_read_at from conversation_members m
       join user_profiles up on up.user_id = m.user_id where m.conversation_id = $1`, [id]);
  const isMember = members.some((m) => m.user_id === actor.id);
  if (!isMember && !actor.isStaff) throw notFound("المحادثة غير موجودة");
  const others = members.filter((m) => m.user_id !== actor.id);
  const blocked = others.length === 1 ? await isBlockedBetween(q, actor.id, others[0].user_id) : false;
  const iBlocked = others.length === 1 && !!(await q.one(`select 1 from user_blocks where blocker_id = $1 and blocked_id = $2`, [actor.id, others[0].user_id]));
  return { ...c, members, others, isMember, blocked, iBlocked };
}

export async function getMessages(q: Q, actor: Actor, conversationId: string, after?: string) {
  const rows = await q.many<ChatMessage>(
    `select id, sender_id, case when deleted_at is null then body end as body, case when deleted_at is null then image_url end as image_url,
            created_at, deleted_at is not null as deleted
       from messages where conversation_id = $1 and ($2::timestamptz is null or created_at > $2) order by created_at asc limit 500`,
    [conversationId, after ?? null]);
  return rows;
}

export async function markRead(q: Q, actor: Actor, conversationId: string) {
  const n = await q.exec(`update conversation_members set last_read_at = now() where conversation_id = $1 and user_id = $2`, [conversationId, actor.id]);
  if (n) {
    const others = await q.many<{ user_id: string }>(`select user_id from conversation_members where conversation_id = $1 and user_id <> $2`, [conversationId, actor.id]);
    await emit(q, { kind: "read", userIds: others.map((o) => o.user_id), conversationId });
  }
}

export const messageSchema = z.object({ body: z.string().trim().max(2000, "الرسالة طويلة جداً").optional().default("") });

const LINK_SPAM = /(https?:\/\/|www\.)\S+/gi;

export async function sendMessage(q: Q, actor: Actor, conversationId: string, body: string, imageUrl?: string | null) {
  const text = (body ?? "").trim();
  if (!text && !imageUrl) throw invalid("اكتب رسالة أو أرفق صورة");
  if (text.length > 2000) throw invalid("الرسالة طويلة جداً");
  const conv = await getConversation(q, actor, conversationId);
  if (!conv.isMember) throw forbidden();
  if (conv.blocked) throw forbidden("لا يمكن إرسال رسائل في هذه المحادثة بسبب الحظر");

  // anti-spam: per-minute rate, repeated identical text, link flooding
  const s = await getSettings(q);
  if (!rateLimit(`msg:${actor.id}`, s.message_rate_per_minute, 60_000).ok) throw new AppError("RATE_LIMITED", "ترسل رسائل كثيرة بسرعة. انتظر قليلاً.");
  if (text) {
    const dupes = (await q.one<{ n: number }>(
      `select count(*)::int n from messages where sender_id = $1 and body = $2 and created_at > now() - interval '10 minutes'`, [actor.id, text]))!.n;
    if (dupes >= 3) throw new AppError("RATE_LIMITED", "لا يمكن تكرار نفس الرسالة عدة مرات");
    if ((text.match(LINK_SPAM) ?? []).length > 3) throw invalid("الرسالة تحتوي على روابط كثيرة");
  }
  const m = (await q.one<{ id: string; created_at: Date }>(
    `insert into messages(conversation_id, sender_id, body, image_url) values ($1,$2,nullif($3,''),$4) returning id, created_at`,
    [conversationId, actor.id, text, imageUrl ?? null]))!;
  await q.exec(`update conversations set last_message_at = $2 where id = $1`, [conversationId, m.created_at]);
  await q.exec(`update conversation_members set last_read_at = $3 where conversation_id = $1 and user_id = $2`, [conversationId, actor.id, m.created_at]);
  const recipients = conv.others.map((o) => o.user_id);
  await emit(q, { kind: "message", userIds: [...recipients, actor.id], conversationId });
  // only notify when the recipient has no unread notification for this chat yet (avoid flooding)
  for (const uid of recipients) {
    const pending = await q.elevated(() => q.one(`select 1 from notifications where user_id = $1 and type = 'message' and read_at is null and link = $2`, [uid, `/messages/${conversationId}`]));
    if (!pending) await notify(q, uid, { type: "message", title: `رسالة جديدة من ${actor.displayName}`, body: text.slice(0, 120) || "📷 صورة", link: `/messages/${conversationId}` });
  }
  return m.id;
}

export async function deleteMessage(q: Q, actor: Actor, messageId: string) {
  const n = await q.exec(`update messages set deleted_at = now() where id = $1 and sender_id = $2 and deleted_at is null`, [messageId, actor.id]);
  if (!n) throw notFound("الرسالة غير موجودة");
}

export async function blockUser(q: Q, actor: Actor, userId: string) {
  if (userId === actor.id) throw invalid("لا يمكنك حظر نفسك");
  await q.exec(`insert into user_blocks(blocker_id, blocked_id) values ($1,$2) on conflict do nothing`, [actor.id, userId]);
}
export async function unblockUser(q: Q, actor: Actor, userId: string) {
  await q.exec(`delete from user_blocks where blocker_id = $1 and blocked_id = $2`, [actor.id, userId]);
}
export async function listBlocked(q: Q, actor: Actor) {
  return q.many<{ user_id: string; name: string }>(
    `select b.blocked_id as user_id, p.display_name as name from user_blocks b join user_profiles p on p.user_id = b.blocked_id where b.blocker_id = $1`, [actor.id]);
}
