import { z } from "zod";
import type { Q } from "../db";
import { requirePermission, type Actor } from "../auth/actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { optionalInt, parse, text } from "../validation";
import { notify, notifyStaff } from "./notifications";
import { audit } from "./audit";
import { afterDeliveryConfirmation, afterScheduleAgreement, canTransition, type TxStatus } from "./workflow";
import { expireOffersForProducts } from "./products";

type NewTx = {
  offerId?: string; groupId?: string; parties: string[];
  items: { productId: string; title: string; value: number; from: string; to: string }[];
  cash: { amount: number; direction: string; payer: string | null };
  agreement: Record<string, unknown>;
};

/** Creates the official exchange record. Caller must have authorised the action. */
export async function createTransaction(q: Q, actor: Actor, t: NewTx): Promise<string> {
  const id = await q.elevated(async () => {
    const row = (await q.one<{ id: string; code: string }>(
      `insert into exchange_transactions(offer_id, group_id, status, cash_difference, cash_direction, cash_payer_id, agreement)
       values ($1,$2,'accepted',$3,$4,$5,$6) returning id, code`,
      [t.offerId ?? null, t.groupId ?? null, t.cash.amount, t.cash.direction, t.cash.payer, JSON.stringify(t.agreement)],
    ))!;
    for (const uid of new Set(t.parties)) await q.exec(`insert into transaction_parties(transaction_id, user_id) values ($1,$2)`, [row.id, uid]);
    for (const it of t.items) {
      await q.exec(`insert into transaction_items(transaction_id, product_id, from_user_id, to_user_id, value_snapshot, title_snapshot) values ($1,$2,$3,$4,$5,$6)`,
        [row.id, it.productId, it.from, it.to, it.value, it.title]);
    }
    await q.exec(`insert into transaction_events(transaction_id, actor_id, type, to_status, data) values ($1,$2,'created','accepted',$3)`,
      [row.id, actor.id, JSON.stringify({ source: t.offerId ? "offer" : "circle", items: t.items.length })]);
    return row.id;
  });
  const productIds = t.items.map((i) => i.productId);
  // other parties' products are outside the actor's RLS write scope → trusted system context
  await q.elevated(() => q.exec(`update products set status = 'reserved' where id = any($1) and status = 'active'`, [productIds]));
  await expireOffersForProducts(q, productIds, "أحد العناصر دخل في عملية تبادل أخرى", t.offerId);
  await notify(q, t.parties.filter((p) => p !== actor.id), {
    type: "transaction_created", title: "تم قبول التبادل وإنشاء عملية رسمية", body: "حدد موعد ومكان التسليم مع الطرف الآخر", link: `/transactions/${id}`,
  });
  return id;
}

async function event(q: Q, txId: string, actorId: string | null, type: string, from: TxStatus | null, to: TxStatus | null, data: Record<string, unknown> = {}) {
  await q.exec(`insert into transaction_events(transaction_id, actor_id, type, from_status, to_status, data) values ($1,$2,$3,$4,$5,$6)`,
    [txId, actorId, type, from, to, JSON.stringify(data)]);
}

export type TxDetail = {
  id: string; code: string; status: TxStatus; offer_id: string | null; group_id: string | null; cash_difference: string; cash_direction: string;
  cash_payer_id: string | null; cash_payer_name: string | null; agreement: { terms?: string | null; message?: string | null };
  meeting_at: Date | null; meeting_place: string | null; meeting_city_id: number | null; meeting_city: string | null; meeting_proposed_by: string | null;
  completed_at: Date | null; cancelled_at: Date | null; cancel_reason: string | null; disputed_at: Date | null; dispute_reason: string | null;
  resolution_note: string | null; created_at: Date;
  parties: { user_id: string; name: string; avatar_url: string | null; schedule_agreed_at: Date | null; delivery_confirmed_at: Date | null }[];
  items: { product_id: string; title_snapshot: string; value_snapshot: string; from_user_id: string; to_user_id: string; image_url: string | null }[];
  events: { id: number; type: string; from_status: string | null; to_status: string | null; data: Record<string, unknown>; actor_name: string | null; created_at: Date }[];
  my_reviews: string[];
};

export async function getTransaction(q: Q, actor: Actor, id: string): Promise<TxDetail> {
  if (!z.string().uuid().safeParse(id).success) throw notFound("العملية غير موجودة");
  const t = await q.one<TxDetail>(
    `select t.*, c.name_ar as meeting_city, pp.display_name as cash_payer_name,
       coalesce((select json_agg(json_build_object('user_id', tp.user_id, 'name', up.display_name, 'avatar_url', up.avatar_url,
          'schedule_agreed_at', tp.schedule_agreed_at, 'delivery_confirmed_at', tp.delivery_confirmed_at) order by up.display_name)
         from transaction_parties tp join user_profiles up on up.user_id = tp.user_id where tp.transaction_id = t.id), '[]') as parties,
       coalesce((select json_agg(json_build_object('product_id', ti.product_id, 'title_snapshot', ti.title_snapshot, 'value_snapshot', ti.value_snapshot,
          'from_user_id', ti.from_user_id, 'to_user_id', ti.to_user_id,
          'image_url', (select url from product_images im where im.product_id = ti.product_id order by sort limit 1)))
         from transaction_items ti where ti.transaction_id = t.id), '[]') as items,
       coalesce((select json_agg(json_build_object('id', e.id, 'type', e.type, 'from_status', e.from_status, 'to_status', e.to_status,
          'data', e.data, 'actor_name', ap.display_name, 'created_at', e.created_at) order by e.id)
         from transaction_events e left join user_profiles ap on ap.user_id = e.actor_id where e.transaction_id = t.id), '[]') as events,
       array(select reviewee_id::text from reviews r where r.transaction_id = t.id and r.reviewer_id = $2) as my_reviews
     from exchange_transactions t
     left join cities c on c.id = t.meeting_city_id
     left join user_profiles pp on pp.user_id = t.cash_payer_id
     where t.id = $1`, [id, actor.id]);
  if (!t) throw notFound("العملية غير موجودة");
  if (!t.parties.some((p) => p.user_id === actor.id) && !actor.isStaff) throw notFound("العملية غير موجودة");
  return t;
}

export async function listTransactions(q: Q, actor: Actor, filter: "active" | "completed" | "all" = "all") {
  const cond = filter === "active" ? `and t.status in ('accepted','scheduled','inspection','disputed')`
    : filter === "completed" ? `and t.status in ('completed','cancelled','expired')` : "";
  return q.many<{ id: string; code: string; status: TxStatus; created_at: Date; meeting_at: Date | null; titles: string[]; others: string[]; is_circle: boolean }>(
    `select t.id, t.code, t.status, t.created_at, t.meeting_at, (t.group_id is not null) as is_circle,
       array(select title_snapshot from transaction_items ti where ti.transaction_id = t.id) as titles,
       array(select up.display_name from transaction_parties tp2 join user_profiles up on up.user_id = tp2.user_id
              where tp2.transaction_id = t.id and tp2.user_id <> $1) as others
     from exchange_transactions t join transaction_parties tp on tp.transaction_id = t.id and tp.user_id = $1
     where true ${cond} order by t.updated_at desc limit 100`, [actor.id]);
}

async function lockTx(q: Q, actor: Actor, id: string) {
  const t = await q.one<{ id: string; status: TxStatus; group_id: string | null; code: string }>(
    `select id, status, group_id, code from exchange_transactions where id = $1 for update`, [id]);
  if (!t) throw notFound("العملية غير موجودة");
  const parties = await q.many<{ user_id: string; schedule_agreed_at: Date | null; delivery_confirmed_at: Date | null }>(
    `select user_id, schedule_agreed_at, delivery_confirmed_at from transaction_parties where transaction_id = $1`, [id]);
  if (!parties.some((p) => p.user_id === actor.id)) throw forbidden("لست طرفاً في هذه العملية");
  return { t, parties, others: parties.filter((p) => p.user_id !== actor.id).map((p) => p.user_id) };
}

export const scheduleSchema = z.object({
  meetingAt: z.string().min(1, "حدد موعد التسليم").refine((v) => !Number.isNaN(Date.parse(v)), "موعد غير صالح")
    .refine((v) => Date.parse(v) > Date.now() - 3600_000, "الموعد يجب أن يكون في المستقبل"),
  meetingPlace: text(300, 3, "حدد مكان التسليم"),
  meetingCityId: optionalInt,
});

/** Propose (or re-propose) the delivery meeting. Proposer agrees implicitly; everyone else must agree. */
export async function proposeSchedule(q: Q, actor: Actor, id: string, input: unknown) {
  const d = parse(scheduleSchema, input);
  const { t, parties, others } = await lockTx(q, actor, id);
  if (!["accepted", "scheduled"].includes(t.status)) throw conflict("لا يمكن تعديل موعد التسليم في هذه المرحلة");
  await q.exec(`update exchange_transactions set meeting_at = $2, meeting_place = $3, meeting_city_id = $4, meeting_proposed_by = $5 where id = $1`,
    [id, new Date(d.meetingAt).toISOString(), d.meetingPlace, d.meetingCityId ?? null, actor.id]);
  // resets the other parties' agreement (their rows are outside the actor's RLS update scope)
  await q.elevated(() => q.exec(`update transaction_parties set schedule_agreed_at = case when user_id = $2 then now() else null end where transaction_id = $1`, [id, actor.id]));
  const next = afterScheduleAgreement(t.status, 1, parties.length);
  if (next !== t.status) await q.exec(`update exchange_transactions set status = $2 where id = $1`, [id, next]);
  await event(q, id, actor.id, "schedule_proposed", t.status, next, { meetingAt: d.meetingAt, place: d.meetingPlace });
  await notify(q, others, { type: "schedule_proposed", title: `موعد تسليم مقترح للعملية ${t.code}`, body: d.meetingPlace, link: `/transactions/${id}` });
}

export async function agreeSchedule(q: Q, actor: Actor, id: string) {
  const { t, parties, others } = await lockTx(q, actor, id);
  const tx = (await q.one<{ meeting_at: Date | null }>(`select meeting_at from exchange_transactions where id = $1`, [id]))!;
  if (!tx.meeting_at) throw conflict("لم يتم اقتراح موعد بعد");
  if (parties.find((p) => p.user_id === actor.id)?.schedule_agreed_at) throw conflict("وافقت على الموعد مسبقاً");
  await q.exec(`update transaction_parties set schedule_agreed_at = now() where transaction_id = $1 and user_id = $2`, [id, actor.id]);
  const agreed = parties.filter((p) => p.schedule_agreed_at).length + 1;
  const next = afterScheduleAgreement(t.status, agreed, parties.length);
  if (next !== t.status) await q.exec(`update exchange_transactions set status = $2 where id = $1`, [id, next]);
  await event(q, id, actor.id, "schedule_agreed", t.status, next);
  await notify(q, others, {
    type: "schedule_agreed", link: `/transactions/${id}`,
    title: next === "scheduled" ? `تم تأكيد موعد التسليم للعملية ${t.code}` : `${actor.displayName} وافق على موعد التسليم`,
  });
}

/** Each party confirms they handed over and received as agreed. Completion requires every party. */
export async function confirmDelivery(q: Q, actor: Actor, id: string) {
  const { t, parties, others } = await lockTx(q, actor, id);
  if (parties.find((p) => p.user_id === actor.id)?.delivery_confirmed_at) throw conflict("أكدت التسليم مسبقاً");
  let next: TxStatus;
  const confirmed = parties.filter((p) => p.delivery_confirmed_at).length + 1;
  try { next = afterDeliveryConfirmation(t.status, confirmed, parties.length); } catch (e) { throw conflict((e as Error).message); }
  await q.exec(`update transaction_parties set delivery_confirmed_at = now() where transaction_id = $1 and user_id = $2`, [id, actor.id]);
  await q.exec(`update exchange_transactions set status = $2::transaction_status, completed_at = case when $2::transaction_status = 'completed' then now() else completed_at end where id = $1`, [id, next]);
  await event(q, id, actor.id, "delivery_confirmed", t.status, next, { confirmed, total: parties.length });
  if (next === "completed") {
    await finalizeCompleted(q, id, t.group_id);
    await notify(q, parties.map((p) => p.user_id), {
      type: "transaction_completed", title: `اكتملت عملية التبادل ${t.code} 🎉`, body: "يمكنك الآن تقييم الطرف الآخر", link: `/transactions/${id}`,
    });
  } else {
    await notify(q, others, { type: "delivery_confirmed", title: `${actor.displayName} أكد التسليم في العملية ${t.code}`, body: "أكّد استلامك لإكمال العملية", link: `/transactions/${id}` });
  }
}

async function finalizeCompleted(q: Q, id: string, groupId: string | null) {
  // Stock with remaining quantity returns to the market; everything else is marked exchanged.
  await q.elevated(() => q.exec(
    `update products p set quantity = greatest(p.quantity - ti.quantity, 0),
        status = case when p.kind = 'stock' and p.quantity - ti.quantity > 0 then 'active'::product_status else 'exchanged'::product_status end
       from transaction_items ti where ti.transaction_id = $1 and ti.product_id = p.id`, [id]));
  if (groupId) await q.elevated(() => q.exec(`update exchange_groups set status = 'completed' where id = $1`, [groupId]));
}

async function releaseProducts(q: Q, id: string) {
  await q.elevated(() => q.exec(`update products p set status = 'active' from transaction_items ti
     where ti.transaction_id = $1 and ti.product_id = p.id and p.status = 'reserved' and p.deleted_at is null`, [id]));
}

export async function cancelTransaction(q: Q, actor: Actor, id: string, reason: string) {
  const r = parse(text(500, 3, "اذكر سبب الإلغاء"), reason);
  const { t, parties, others } = await lockTx(q, actor, id);
  if (!canTransition(t.status, "cancelled") || t.status === "disputed") throw conflict("لا يمكن إلغاء العملية في هذه المرحلة");
  if (parties.some((p) => p.delivery_confirmed_at)) throw conflict("أكد أحد الأطراف التسليم بالفعل. إذا كانت هناك مشكلة، افتح نزاعاً ليراجعه فريق عكاظ.");
  await q.exec(`update exchange_transactions set status = 'cancelled', cancelled_at = now(), cancel_reason = $2 where id = $1`, [id, r]);
  await releaseProducts(q, id);
  if (t.group_id) await q.elevated(() => q.exec(`update exchange_groups set status = 'cancelled' where id = $1`, [t.group_id]));
  await event(q, id, actor.id, "cancelled", t.status, "cancelled", { reason: r });
  await notify(q, others, { type: "transaction_cancelled", title: `ألغى ${actor.displayName} العملية ${t.code}`, body: r, link: `/transactions/${id}` });
}

export async function disputeTransaction(q: Q, actor: Actor, id: string, reason: string) {
  const r = parse(text(1000, 10, "اشرح المشكلة في 10 أحرف على الأقل"), reason);
  const { t, others } = await lockTx(q, actor, id);
  if (!canTransition(t.status, "disputed")) throw conflict("لا يمكن فتح نزاع في هذه المرحلة");
  await q.exec(`update exchange_transactions set status = 'disputed', disputed_at = now(), dispute_reason = $2 where id = $1`, [id, r]);
  await event(q, id, actor.id, "disputed", t.status, "disputed", { reason: r });
  await notify(q, others, { type: "transaction_disputed", title: `تم فتح نزاع على العملية ${t.code}`, body: "سيقوم فريق عكاظ بمراجعة العملية", link: `/transactions/${id}` });
  await notifyStaff(q, "transactions.manage", { type: "admin_dispute", title: `نزاع جديد: ${t.code}`, body: r, link: `/admin/transactions/${id}` });
}

export async function resolveDispute(q: Q, actor: Actor, id: string, outcome: "completed" | "cancelled", note: string) {
  requirePermission(actor, "transactions.manage");
  const n = parse(text(1000, 3, "اكتب ملاحظة القرار"), note);
  const t = await q.one<{ status: TxStatus; group_id: string | null; code: string }>(`select status, group_id, code from exchange_transactions where id = $1 for update`, [id]);
  if (!t) throw notFound();
  if (t.status !== "disputed") throw conflict("العملية ليست في حالة نزاع");
  await q.exec(`update exchange_transactions set status = $2::transaction_status, resolution_note = $3, resolved_by = $4,
     completed_at = case when $2::transaction_status = 'completed' then now() else null end, cancelled_at = case when $2::transaction_status = 'cancelled' then now() else null end where id = $1`,
    [id, outcome, n, actor.id]);
  if (outcome === "completed") await finalizeCompleted(q, id, t.group_id);
  else { await releaseProducts(q, id); if (t.group_id) await q.exec(`update exchange_groups set status = 'cancelled' where id = $1`, [t.group_id]); }
  await event(q, id, actor.id, "dispute_resolved", "disputed", outcome, { note: n });
  await audit(q, actor, "transaction.resolve", "transaction", id, { outcome, note: n });
  const parties = await q.many<{ user_id: string }>(`select user_id from transaction_parties where transaction_id = $1`, [id]);
  await notify(q, parties.map((p) => p.user_id), { type: "dispute_resolved", title: `تم البت في نزاع العملية ${t.code}`, body: n, link: `/transactions/${id}` });
}

export function assertTxId(id: string) {
  if (!z.string().uuid().safeParse(id).success) throw invalid("معرّف غير صالح");
}
