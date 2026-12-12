import { requireUser, load } from "@/server/web";
import { listReviewsFor, ratingBreakdown } from "@/server/services/reviews";
import { Card, Empty, PageHeader, Stars } from "@/components/ui";
import { ReviewList } from "@/components/ReviewList";
export const metadata = { title: "تقييماتي" };
export default async function Reviews() {
  const actor = await requireUser();
  const d = await load(async (q) => ({ list: await listReviewsFor(q, actor.id), b: await ratingBreakdown(q, actor.id),
    given: await q.many<{ id: string; rating: number; comment: string | null; created_at: Date; reviewer_name: string; reviewer_id: string; commitment_rating: number; accuracy_rating: number; communication_rating: number }>(
      `select r.id, r.rating, r.comment, r.created_at, p.display_name reviewer_name, r.reviewee_id reviewer_id, r.commitment_rating, r.accuracy_rating, r.communication_rating
         from reviews r join user_profiles p on p.user_id = r.reviewee_id where r.reviewer_id = $1 order by r.created_at desc`, [actor.id]) }));
  return (
    <>
      <PageHeader title="التقييمات" subtitle="التقييم متاح فقط لعمليات التبادل المكتملة" />
      {d.list.length > 0 && <Card className="mb-5 grid grid-cols-3 gap-3 p-5 text-center">
        {[["الالتزام", d.b.commitment], ["مطابقة الوصف", d.b.accuracy], ["التعامل", d.b.communication]].map(([l, v]) => <div key={l}><p className="text-2xl font-bold text-emerald-deep">{v ?? "—"}</p><Stars value={Number(v)} /><p className="text-xs text-charcoal/60">{l}</p></div>)}
      </Card>}
      <h2 className="mb-3 font-bold">تقييمات حصلت عليها</h2>
      {d.list.length ? <ReviewList items={d.list} /> : <Empty title="لا توجد تقييمات بعد" body="أكمل أول عملية تبادل لتحصل على تقييم." />}
      {d.given.length > 0 && <><h2 className="mb-3 mt-8 font-bold">تقييمات كتبتها</h2><ReviewList items={d.given} prefix="لـ " /></>}
    </>
  );
}
