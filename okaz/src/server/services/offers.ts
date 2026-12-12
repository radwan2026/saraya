import { z } from "zod";
import type { Q } from "../db";
import type { Actor } from "../auth/actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { money, parse, text } from "../validation";
import { enforceRateLimit } from "../ratelimit";
import { getSettings } from "./settings";
import { notify } from "./notifications";
import { offerActionAllowed, cashPayer } from "./workflow";
import { createTransaction } from "./transactions";
import { isBlockedBetween } from "./messages";

export const offerSchema = z.object({
  offeredProductIds: z.array(z.string().uuid()).max(5, "يمكنك تقديم 5 عناصر كحد أقصى").default([]),
  requestedProductIds: z.array(z.string().uuid()).min(1, "اختر عنصراً مطلوباً واحداً على الأقل").max(5),
  cashDifference: money,
  cashDirection: z.enum(["none", "offerer_pays", "receiver_pays"]).default("none"),
  message: text(1000).optional().default(""),
  terms: text(1000).optional().default(""),
});

type ProductRow = { id: string; owner_id: string; status: string; title: string; accepts_direct: boolean; accepts_cash_difference: boolean; deleted_at: Date | null };

async function loadProducts(q: Q, ids: string[]) {
  return q.many<ProductRow>(`select id, owner_id, status, title, accepts_direct, accepts_cash_difference, deleted_at from products where id = any($1)`, [ids]);
}

function normaliseCash(d: z.infer<typeof offerSchema>) {
  if (d.cashDifference === 0) return { amount: 0, direction: "none" as const };
  if (d.cashDirection === "none") throw invalid("حدد من يدفع فرق القيمة", { cashDirection: "مطلوب" });
  return { amount: d.cashDifference, direction: d.cashDirection };
}

async function insertOffer(q: Q, args: {
  productId: string; from: string; to: string; parent?: string; d: z.infer<typeof offerSchema>; cash: { amount: number; direction: string };
}) {
  const s = await getSettings(q);
  const o = (await q.one<{ id: string }>(
    `insert into exchange_offers(product_id, from_user_id, to_user_id, parent_offer_id, cash_difference, cash_direction, message, terms, expires_at)
     values ($1,$2,$3,$4,$5,$6,nullif($7,''),nullif($8,''), now() + ($9 || ' days')::interval) returning id`,
    [args.productId, args.from, args.to, args.parent ?? null, args.cash.amount, args.cash.direction, args.d.message, args.d.terms, String(s.offer_expiry_days)],
  ))!;
  for (const pid of [...new Set(args.d.offeredProductIds)]) {
    await q.exec(`insert into exchange_offer_items(offer_id, product_id, side) values ($1,$2,'offered')`, [o.id, pid]);
  }
  for (const pid of [...new Set(args.d.requestedProductIds)]) {
    await q.exec(`insert into exchange_offer_items(offer_id, product_id, side) values ($1,$2,'requested')`, [o.id, pid]);
  }
  return o.id;
}

/** Validates both sides of an offer: ownership, availability and the listing's accepted exchange types. */
async function validateSides(q: Q, fromId: string, toId: string, d: z.infer<typeof offerSchema>, cashAmount: number) {
  if (!d.offeredProductIds.length && cashAmount === 0) throw invalid("أضف منتجاً أو خدمة من ممتلكاتك لتقديمها في العرض");
  const overlap = d.offeredProductIds.filter((id) => d.requestedProductIds.includes(id));
  if (overlap.length) throw invalid("لا يمكن أن يكون العنصر مطلوباً ومقدماً في نفس الوقت");
  const all = await loadProducts(q, [...d.offeredProductIds, ...d.requestedProductIds]);
  const byId = new Map(all.map((p) => [p.id, p]));
  for (const id of d.offeredProductIds) {
    const p = byId.get(id);
    if (!p || p.deleted_at) throw invalid("أحد العناصر المقدمة غير موجود");
    if (p.owner_id !== fromId) throw forbidden("لا يمكنك تقديم عنصر لا تملكه");
    if (p.status !== "active") throw conflict(`العنصر «${p.title}» غير متاح حالياً للتبادل`);
  }
  for (const id of d.requestedProductIds) {
    const p = byId.get(id);
    if (!p || p.deleted_at) throw invalid("أحد العناصر المطلوبة غير موجود");
    if (p.owner_id !== toId) throw invalid("جميع العناصر المطلوبة يجب أن تكون لنفس صاحب العرض");
    if (p.status !== "active") throw conflict(`العنصر «${p.title}» غير متاح حالياً للتبادل`);
    if (!p.accepts_direct) throw conflict(`صاحب «${p.title}» يقبل التبادل متعدد الأطراف فقط (دائرة عكاظ)`);
    if (cashAmount > 0 && !p.accepts_cash_difference) throw conflict(`صاحب «${p.title}» لا يقبل فرق قيمة نقدي`);
  }
  return byId;
}

export async function createOffer(q: Q, actor: Actor, input: unknown) {
  const s = await getSettings(q);
  if (s.require_phone_verification && !actor.phoneVerified) throw forbidden("يرجى توثيق رقم هاتفك قبل تقديم عروض التبادل");
  enforceRateLimit(`offer:${actor.id}`, 20, 3600_000, "قدمت عروضاً كثيرة خلال ساعة. حاول لاحقاً.");
  const d = parse(offerSchema, input);
  const cash = normaliseCash(d);
  const main = (await loadProducts(q, [d.requestedProductIds[0]]))[0];
  if (!main || main.deleted_at) throw notFound("العرض المطلوب غير موجود");
  if (main.owner_id === actor.id) throw invalid("لا يمكنك تقديم عرض على عرضك الخاص");
  if (await isBlockedBetween(q, actor.id, main.owner_id)) throw forbidden("لا يمكن التواصل مع هذا المستخدم");
  await validateSides(q, actor.id, main.owner_id, d, cash.amount);
  const dup = await q.one(`select 1 from exchange_offers where product_id = $1 and from_user_id = $2 and status = 'pending' and expires_at > now()`, [main.id, actor.id]);
  if (dup) throw conflict("لديك عرض قائم على هذا العرض بالفعل. يمكنك سحبه وتقديم عرض جديد.");
  const id = await insertOffer(q, { productId: main.id, from: actor.id, to: main.owner_id, d, cash });
  await notify(q, main.owner_id, {
    type: "offer_received", title: `عرض تبادل جديد على «${main.title}»`, body: `من ${actor.displayName}`, link: `/offers/${id}`,
  });
  return id;
}

export type OfferDetail = {
  id: string; product_id: string; product_title: string; from_user_id: string; to_user_id: string; parent_offer_id: string | null;
  status: string; cash_difference: string; cash_direction: "none" | "offerer_pays" | "receiver_pays"; message: string | null; terms: string | null;
  expires_at: Date; responded_at: Date | null; created_at: Date; from_name: string; to_name: string; transaction_id: string | null;
  is_expired: boolean; counter_id: string | null;
  items: { product_id: string; side: "offered" | "requested"; title: string; estimated_value: string; image_url: string | null; status: string; kind: string }[];
};

export async function getOffer(q: Q, actor: Actor, id: string): Promise<OfferDetail> {
  if (!z.string().uuid().safeParse(id).success) throw notFound("العرض غير موجود");
  const o = await q.one<OfferDetail>(
    `select o.*, p.title as product_title, fp.display_name as from_name, tp.display_name as to_name,
       (o.expires_at <= now()) as is_expired,
       (select t.id from exchange_transactions t where t.offer_id = o.id) as transaction_id,
       (select c.id from exchange_offers c where c.parent_offer_id = o.id order by c.created_at desc limit 1) as counter_id,
       coalesce((select json_agg(json_build_object('product_id', i.product_id, 'side', i.side, 'title', ip.title, 'estimated_value', ip.estimated_value,
          'status', ip.status, 'kind', ip.kind,
          'image_url', (select url from product_images im where im.product_id = ip.id order by sort limit 1)) order by i.side, ip.title)
         from exchange_offer_items i join products ip on ip.id = i.product_id where i.offer_id = o.id), '[]') as items
     from exchange_offers o join products p on p.id = o.product_id
     join user_profiles fp on fp.user_id = o.from_user_id join user_profiles tp on tp.user_id = o.to_user_id
     where o.id = $1`, [id]);
  // RLS already hides offers of other users; this check keeps the error message friendly.
  if (!o || (o.from_user_id !== actor.id && o.to_user_id !== actor.id && !actor.isStaff)) throw notFound("العرض غير موجود");
  return o;
}

export async function offerChain(q: Q, id: string) {
  return q.many<{ id: string; status: string; from_name: string; created_at: Date }>(
    `with recursive up as (select id, parent_offer_id from exchange_offers where id = $1
        union all select e.id, e.parent_offer_id from exchange_offers e join up on e.id = up.parent_offer_id),
      root as (select id from up where parent_offer_id is null),
      down as (select id from root union all select e.id from exchange_offers e join down on e.parent_offer_id = down.id)
     select o.id, o.status, p.display_name as from_name, o.created_at from exchange_offers o
       join user_profiles p on p.user_id = o.from_user_id where o.id in (select id from down) order by o.created_at`, [id]);
}

export async function listOffers(q: Q, actor: Actor, box: "received" | "sent" | "negotiating" | "all") {
  await expireStaleOffers(q);
  const cond = {
    received: `o.to_user_id = $1`,
    sent: `o.from_user_id = $1`,
    negotiating: `(o.to_user_id = $1 or o.from_user_id = $1) and o.status = 'pending' and o.parent_offer_id is not null`,
    all: `(o.to_user_id = $1 or o.from_user_id = $1)`,
  }[box];
  return q.many<{ id: string; status: string; product_id: string; product_title: string; image_url: string | null; from_name: string; to_name: string;
    from_user_id: string; created_at: Date; expires_at: Date; offered_count: number; cash_difference: string; parent_offer_id: string | null }>(
    `select o.id, o.status, o.product_id, p.title as product_title, o.from_user_id, o.created_at, o.expires_at, o.cash_difference, o.parent_offer_id,
       (select url from product_images im where im.product_id = p.id order by sort limit 1) as image_url,
       fp.display_name as from_name, tp.display_name as to_name,
       (select count(*) from exchange_offer_items i where i.offer_id = o.id and i.side = 'offered')::int as offered_count
     from exchange_offers o join products p on p.id = o.product_id
     join user_profiles fp on fp.user_id = o.from_user_id join user_profiles tp on tp.user_id = o.to_user_id
     where ${cond} order by (o.status = 'pending') desc, o.created_at desc limit 100`, [actor.id]);
}

export async function expireStaleOffers(q: Q) {
  await q.elevated(() => q.exec(`update exchange_offers set status = 'expired' where status = 'pending' and expires_at <= now()`));
}

async function lockOffer(q: Q, actor: Actor, id: string) {
  const o = await q.one<{ id: string; status: "pending"; from_user_id: string; to_user_id: string; product_id: string; expires_at: Date;
    cash_difference: string; cash_direction: "none" | "offerer_pays" | "receiver_pays"; terms: string | null; message: string | null }>(
    `select * from exchange_offers where id = $1 for update`, [id]);
  if (!o || (o.from_user_id !== actor.id && o.to_user_id !== actor.id)) throw notFound("العرض غير موجود");
  return { o, role: (o.from_user_id === actor.id ? "sender" : "recipient") as "sender" | "recipient" };
}

export async function respondToOffer(q: Q, actor: Actor, id: string, action: "accept" | "reject" | "withdraw", reason?: string) {
  const { o, role } = await lockOffer(q, actor, id);
  const err = offerActionAllowed(o.status, action, role, new Date(o.expires_at) <= new Date());
  if (err) throw conflict(err);
  const title = (await q.one<{ title: string }>(`select title from products where id = $1`, [o.product_id]))!.title;

  if (action === "reject" || action === "withdraw") {
    await q.exec(`update exchange_offers set status = $2, responded_at = now() where id = $1`, [id, action === "reject" ? "rejected" : "withdrawn"]);
    const other = role === "sender" ? o.to_user_id : o.from_user_id;
    await notify(q, other, {
      type: `offer_${action}`, link: `/offers/${id}`, body: reason,
      title: action === "reject" ? `تم رفض عرضك على «${title}»` : `تم سحب عرض التبادل على «${title}»`,
    });
    return { offerId: id };
  }

  // accept: every item on both sides must still be available — lock them to prevent double-acceptance.
  // Row locks need UPDATE rights under RLS; the counterparty's products are outside the actor's
  // write scope, so lock in trusted context (authorisation was checked above).
  const items = await q.elevated(() => q.many<{ product_id: string; side: string; owner_id: string; status: string; title: string; estimated_value: string; quantity: number }>(
    `select i.product_id, i.side, p.owner_id, p.status, p.title, p.estimated_value, p.quantity
       from exchange_offer_items i join products p on p.id = i.product_id where i.offer_id = $1 order by p.id for update of p`, [id]));
  for (const it of items) {
    const expectedOwner = it.side === "offered" ? o.from_user_id : o.to_user_id;
    if (it.owner_id !== expectedOwner || it.status !== "active") throw conflict(`العنصر «${it.title}» لم يعد متاحاً، لا يمكن قبول العرض`);
  }
  await q.exec(`update exchange_offers set status = 'accepted', responded_at = now() where id = $1`, [id]);
  const txId = await createTransaction(q, actor, {
    offerId: id,
    parties: [o.from_user_id, o.to_user_id],
    items: items.map((it) => ({
      productId: it.product_id, title: it.title, value: Number(it.estimated_value),
      from: it.side === "offered" ? o.from_user_id : o.to_user_id,
      to: it.side === "offered" ? o.to_user_id : o.from_user_id,
    })),
    cash: { amount: Number(o.cash_difference), direction: o.cash_direction, payer: cashPayer(o.cash_direction, o.from_user_id, o.to_user_id) },
    agreement: { terms: o.terms, message: o.message },
  });
  return { offerId: id, transactionId: txId };
}

export async function counterOffer(q: Q, actor: Actor, id: string, input: unknown) {
  const { o, role } = await lockOffer(q, actor, id);
  const err = offerActionAllowed(o.status, "counter", role, new Date(o.expires_at) <= new Date());
  if (err) throw conflict(err);
  // The recipient becomes the sender: "offered" = recipient's items, "requested" = original sender's items.
  const d = parse(offerSchema, input);
  const cash = normaliseCash(d);
  if (!d.offeredProductIds.length) throw invalid("العرض المضاد يجب أن يتضمن عنصراً واحداً على الأقل من ممتلكاتك");
  await validateCounterSides(q, actor.id, o.from_user_id, d);
  await q.exec(`update exchange_offers set status = 'countered', responded_at = now() where id = $1`, [id]);
  const newId = await insertOffer(q, { productId: o.product_id, from: actor.id, to: o.from_user_id, parent: id, d, cash });
  await notify(q, o.from_user_id, { type: "offer_countered", title: "وصلك عرض مضاد", body: `من ${actor.displayName}`, link: `/offers/${newId}` });
  return newId;
}

/** Counter offers may request any of the counterpart's active items regardless of accepts_direct (they initiated). */
async function validateCounterSides(q: Q, fromId: string, toId: string, d: z.infer<typeof offerSchema>) {
  const all = await loadProducts(q, [...d.offeredProductIds, ...d.requestedProductIds]);
  const byId = new Map(all.map((p) => [p.id, p]));
  for (const [ids, owner] of [[d.offeredProductIds, fromId], [d.requestedProductIds, toId]] as const) {
    for (const pid of ids) {
      const p = byId.get(pid);
      if (!p || p.deleted_at || p.owner_id !== owner) throw invalid("عنصر غير صالح في العرض المضاد");
      if (p.status !== "active") throw conflict(`العنصر «${p.title}» غير متاح حالياً`);
    }
  }
}
