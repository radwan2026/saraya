import Link from "next/link";
import { requireUser, load } from "@/server/web";
import { getProduct } from "@/server/services/products";
import { OfferBuilder, type Item } from "@/components/OfferBuilder";
import { Alert, PageHeader, LinkButton } from "@/components/ui";

export const metadata = { title: "تقديم عرض تبادل" };

const ITEMS = `select p.id, p.title, p.estimated_value::float as value, p.kind,
  (select url from product_images i where i.product_id = p.id order by sort limit 1) as image
  from products p where p.owner_id = $1 and p.status = 'active' and p.deleted_at is null order by p.published_at desc`;

export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireUser();
  const { id } = await params;
  const d = await load(async (q) => {
    const p = await getProduct(q, id, actor);
    return { p, mine: await q.many<Item>(ITEMS, [actor.id]), theirs: await q.many<Item>(ITEMS, [p.owner_id]) };
  });
  if (d.p.owner_id === actor.id) return <div className="mx-auto max-w-2xl px-4 py-10"><Alert tone="warn">هذا عرضك الخاص — لا يمكنك تقديم عرض عليه.</Alert></div>;
  if (d.p.status !== "active") return <div className="mx-auto max-w-2xl px-4 py-10"><Alert tone="warn">هذا العرض غير متاح للتبادل حالياً.</Alert><LinkButton href="/explore" className="mt-4">تصفح عروضاً أخرى</LinkButton></div>;
  if (!d.p.accepts_direct) return (
    <div className="mx-auto max-w-2xl px-4 py-10"><Alert tone="info">صاحب هذا العرض يقبل التبادل عبر <b>دائرة عكاظ</b> فقط. أضف عروضك وفعّل خيار الدائرة، وسنقترح عليك سلاسل تبادل مناسبة.</Alert>
      <LinkButton href="/circles" className="mt-4">اذهب إلى دائرة عكاظ</LinkButton></div>
  );
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader title="قدّم عرض تبادل" subtitle={<>على «<Link href={`/products/${id}`} className="font-semibold text-brand">{d.p.title}</Link>» من {d.p.business_name ?? d.p.owner_name}</>} />
      {!actor.phoneVerified && <Alert tone="warn" className="mb-4">يجب <Link href="/verify-phone" className="font-bold underline">توثيق رقم هاتفك</Link> قبل إرسال العروض.</Alert>}
      <OfferBuilder mode="new" targetId={id} mine={d.mine} theirs={d.theirs} acceptsCash={d.p.accepts_cash_difference} />
    </div>
  );
}
