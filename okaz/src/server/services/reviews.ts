import { z } from "zod";
import type { Q } from "../db";
import type { Actor } from "../auth/actor";
import { conflict, forbidden, notFound } from "../errors";
import { parse, text } from "../validation";
import { notify } from "./notifications";

const star = z.preprocess(Number, z.number({ message: "اختر تقييماً" }).int().min(1, "اختر تقييماً من 1 إلى 5").max(5));
export const reviewSchema = z.object({
  revieweeId: z.string().uuid(),
  rating: star, commitment: star, accuracy: star, communication: star,
  comment: text(1000).optional().default(""),
});

/** Only parties of a COMPLETED transaction may review each other, once per counterpart. */
export async function createReview(q: Q, actor: Actor, transactionId: string, input: unknown) {
  const d = parse(reviewSchema, input);
  const t = await q.one<{ status: string; code: string }>(`select status, code from exchange_transactions where id = $1`, [transactionId]);
  if (!t) throw notFound("العملية غير موجودة");
  const parties = await q.many<{ user_id: string }>(`select user_id from transaction_parties where transaction_id = $1`, [transactionId]);
  const ids = parties.map((p) => p.user_id);
  if (!ids.includes(actor.id)) throw forbidden("يمكن التقييم فقط لأطراف العملية");
  if (!ids.includes(d.revieweeId) || d.revieweeId === actor.id) throw forbidden("لا يمكن تقييم هذا المستخدم ضمن هذه العملية");
  if (t.status !== "completed") throw conflict("يمكن التقييم فقط بعد اكتمال عملية التبادل");
  const done = await q.one(`select 1 from reviews where transaction_id = $1 and reviewer_id = $2 and reviewee_id = $3`, [transactionId, actor.id, d.revieweeId]);
  if (done) throw conflict("قمت بتقييم هذا الطرف مسبقاً");
  await q.exec(
    `insert into reviews(transaction_id, reviewer_id, reviewee_id, rating, commitment_rating, accuracy_rating, communication_rating, comment)
     values ($1,$2,$3,$4,$5,$6,$7,nullif($8,''))`,
    [transactionId, actor.id, d.revieweeId, d.rating, d.commitment, d.accuracy, d.communication, d.comment]);
  await notify(q, d.revieweeId, { type: "review_received", title: `قيّمك ${actor.displayName} بـ ${d.rating} من 5`, link: `/users/${d.revieweeId}` });
}

export async function listReviewsFor(q: Q, userId: string, limit = 30) {
  return q.many<{ id: string; rating: number; commitment_rating: number; accuracy_rating: number; communication_rating: number; comment: string | null;
    created_at: Date; reviewer_name: string; reviewer_id: string }>(
    `select r.id, r.rating, r.commitment_rating, r.accuracy_rating, r.communication_rating, r.comment, r.created_at, p.display_name as reviewer_name, r.reviewer_id
       from reviews r join user_profiles p on p.user_id = r.reviewer_id where r.reviewee_id = $1 and not r.is_hidden order by r.created_at desc limit $2`,
    [userId, limit]);
}

export async function ratingBreakdown(q: Q, userId: string) {
  return (await q.one<{ commitment: string | null; accuracy: string | null; communication: string | null }>(
    `select round(avg(commitment_rating)::numeric,1) commitment, round(avg(accuracy_rating)::numeric,1) accuracy,
            round(avg(communication_rating)::numeric,1) communication from reviews where reviewee_id = $1 and not is_hidden`, [userId]))!;
}
