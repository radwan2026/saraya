import Link from "next/link";
import { ArrowLeftRight, Clock, MessageCircle, CheckCircle2, XCircle, Undo2, History } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { getOffer, offerChain } from "@/server/services/offers";
import { OfferBuilder, type Item } from "@/components/OfferBuilder";
import { Card, StatusBadge, Badge, btn, Alert } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { respondOfferAction } from "@/app/actions/exchange";
import { startChatAction } from "@/app/actions/social";
import { OFFER_STATUS, CASH_DIRECTION, lyd, dateAr, timeAgo, KIND_LABEL } from "@/lib/format";

export const metadata = { title: "عرض تبادل" };

export default async function OfferDetail({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireUser();
  const { id } = await params;
  const d = await load(async (q) => {
    const o = await getOffer(q, actor, id);
    const chain = await offerChain(q, id);
    const counterData = o.to_user_id === actor.id && o.status === "pending" ? {
      mine: await q.many<Item>(`select p.id, p.title, p.estimated_value::float value, p.kind, (select url from product_images i where i.product_id = p.id order by sort limit 1) image
                                 from products p where p.owner_id = $1 and p.status = 'active' and p.deleted_at is null`, [actor.id]),
      theirs: await q.many<Item>(`select p.id, p.title, p.estimated_value::float value, p.kind, (select url from product_images i where i.product_id = p.id order by sort limit 1) image
                                 from products p where p.owner_id = $1 and p.status = 'active' and p.deleted_at is null`, [o.from_user_id]),
    } : null;
    return { o, chain, counterData };
  });
  const { o } = d;
  const isRecipient = o.to_user_id === actor.id;
  const other = isRecipient ? { id: o.from_user_id, name: o.from_name } : { id: o.to_user_id, name: o.to_name };
  const offered = o.items.filter((i) => i.side === "offered"), requested = o.items.filter((i) => i.side === "requested");
  const sum = (a: typeof offered) => a.reduce((s, i) => s + Number(i.estimated_value), 0);
  const live = o.status === "pending" && !o.is_expired;
  const Side = ({ title, owner, items }: { title: string; owner: string; items: typeof offered }) => (
    <div className="flex-1 rounded-2xl bg-ivory p-4">
      <h3 className="text-sm text-charcoal/60">{title} — <b className="text-charcoal">{owner}</b></h3>
      <ul className="mt-3 space-y-2">
        {items.map((i) => (
          <li key={i.product_id}><Link href={`/products/${i.product_id}`} className="flex items-center gap-3 rounded-xl bg-white p-2 hover:ring-1 hover:ring-brand/30">
            {i.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={i.image_url} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="h-14 w-14 rounded-lg bg-mist" />}
            <span className="min-w-0"><span className="block truncate font-semibold">{i.title}</span><span className="text-sm text-brand">{lyd(i.estimated_value)}</span> <Badge tone="gray">{KIND_LABEL[i.kind]}</Badge></span>
          </Link></li>
        ))}
        {!items.length && <li className="text-sm text-charcoal/50">لا عناصر — فرق قيمة فقط</li>}
      </ul>
      <p className="mt-3 text-sm">الإجمالي التقديري: <b>{lyd(sum(items))}</b></p>
    </div>
  );
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-charcoal/55">{isRecipient ? "عرض مستلم" : "عرض مرسل"}{o.parent_offer_id && " · عرض مضاد"}</p>
          <h1 className="text-2xl font-bold text-emerald-deep">عرض تبادل على «{o.product_title}»</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-charcoal/60"><StatusBadge map={OFFER_STATUS} status={o.is_expired && o.status === "pending" ? "expired" : o.status} />
            <span><Clock className="me-1 inline h-3.5 w-3.5" />أُرسل {timeAgo(o.created_at)}</span>{live && <span>· ينتهي {dateAr(o.expires_at, true)}</span>}</p>
        </div>
        <form action={startChatAction}><input type="hidden" name="userId" value={other.id} /><input type="hidden" name="productId" value={o.product_id} />
          <button className={btn("outline")}><MessageCircle className="h-4 w-4" />تفاوض مع {other.name}</button></form>
      </div>

      <Card className="p-5">
        <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
          <Side title="يقدّم" owner={o.from_name} items={offered} />
          <ArrowLeftRight className="mx-auto h-7 w-7 shrink-0 text-gold-dark" aria-hidden />
          <Side title="مقابل" owner={o.to_name} items={requested} />
        </div>
        {Number(o.cash_difference) > 0 && <Alert tone="warn" className="mt-4">فرق قيمة اختياري: <b>{lyd(o.cash_difference)}</b> — {CASH_DIRECTION[o.cash_direction]}. يُدفع مباشرة بين الطرفين عند التسليم.</Alert>}
        {o.message && <div className="mt-4"><h3 className="text-sm font-semibold text-charcoal/60">الرسالة</h3><p className="mt-1 whitespace-pre-line">{o.message}</p></div>}
        {o.terms && <div className="mt-3"><h3 className="text-sm font-semibold text-charcoal/60">شروط التبادل</h3><p className="mt-1 whitespace-pre-line">{o.terms}</p></div>}
      </Card>

      {o.transaction_id && <Alert tone="success" className="mt-4">تم قبول هذا العرض. <Link href={`/transactions/${o.transaction_id}`} className="font-bold underline">انتقل إلى عملية التبادل</Link></Alert>}
      {o.counter_id && <Alert tone="info" className="mt-4">تم الرد بعرض مضاد. <Link href={`/offers/${o.counter_id}`} className="font-bold underline">عرض العرض المضاد</Link></Alert>}

      {live && isRecipient && (
        <div className="mt-6 flex flex-wrap gap-2">
          <form action={respondOfferAction}><input type="hidden" name="offerId" value={o.id} /><input type="hidden" name="action" value="accept" />
            <ConfirmSubmit size="lg" title="قبول العرض؟" body="سيتم إنشاء عملية تبادل رسمية، وحجز العناصر، وإغلاق العروض الأخرى عليها." confirmText="نعم، أقبل"><CheckCircle2 className="h-5 w-5" />قبول العرض</ConfirmSubmit></form>
          <a href="#counter" className={btn("gold", "lg")}><ArrowLeftRight className="h-5 w-5" />عرض مضاد</a>
          <form action={respondOfferAction}><input type="hidden" name="offerId" value={o.id} /><input type="hidden" name="action" value="reject" />
            <ConfirmSubmit size="lg" variant="ghost" danger title="رفض العرض؟" confirmText="رفض"><XCircle className="h-5 w-5" />رفض</ConfirmSubmit></form>
        </div>
      )}
      {live && !isRecipient && (
        <form action={respondOfferAction} className="mt-6"><input type="hidden" name="offerId" value={o.id} /><input type="hidden" name="action" value="withdraw" />
          <ConfirmSubmit variant="ghost" danger title="سحب العرض؟" body="لن يتمكن الطرف الآخر من قبوله بعد السحب." confirmText="سحب العرض"><Undo2 className="h-4 w-4" />سحب العرض</ConfirmSubmit></form>
      )}

      {d.chain.length > 1 && (
        <Card className="mt-6 p-5">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><History className="h-4 w-4" />مسار التفاوض</h2>
          <ol className="space-y-2 border-s-2 border-gold/40 ps-4">
            {d.chain.map((c) => (
              <li key={c.id} className="text-sm"><Link href={`/offers/${c.id}`} className={c.id === o.id ? "font-bold text-brand" : "hover:text-brand"}>{c.from_name}</Link> · <StatusBadge map={OFFER_STATUS} status={c.status} /> · {timeAgo(c.created_at)}</li>
            ))}
          </ol>
        </Card>
      )}

      {d.counterData && live && (
        <section id="counter" className="mt-10 scroll-mt-32">
          <h2 className="mb-1 text-xl font-bold text-emerald-deep">قدّم عرضاً مضاداً</h2>
          <p className="mb-5 text-sm text-charcoal/60">عدّل ما تقدمه وما تطلبه من {o.from_name}. سيُغلق العرض الحالي ويبدأ عرض جديد.</p>
          <OfferBuilder mode="counter" targetId={o.product_id} offerId={o.id} mine={d.counterData.mine} theirs={d.counterData.theirs} acceptsCash
            defaults={{ offered: requested.map((i) => i.product_id).filter((pid) => d.counterData!.mine.some((m) => m.id === pid)), requested: offered.map((i) => i.product_id) }} />
        </section>
      )}
    </div>
  );
}
