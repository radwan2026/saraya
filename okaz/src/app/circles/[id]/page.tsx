import Link from "next/link";
import { ArrowDown, CheckCircle2, Circle, XCircle, MessageCircle, Users } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { getGroup } from "@/server/services/circles";
import { Card, StatusBadge, Alert, btn, LinkButton } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { respondCircleAction, cancelCircleAction } from "@/app/actions/exchange";
import { GROUP_STATUS, lyd, dateAr } from "@/lib/format";

export const metadata = { title: "دائرة عكاظ" };

export default async function CirclePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireUser();
  const { id } = await params;
  const g = await load((q) => getGroup(q, actor, id));
  const me = g.members.find((m) => m.user_id === actor.id);
  const accepted = g.members.filter((m) => m.status === "accepted").length;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <p className="text-sm text-charcoal/55">دائرة عكاظ ⭕</p>
      <h1 className="flex items-center gap-2 text-2xl font-bold text-emerald-deep"><Users className="h-6 w-6" />تبادل بين {g.members.length} أطراف</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm"><StatusBadge map={GROUP_STATUS} status={g.status} /><span className="text-charcoal/60">وافق {accepted} من {g.members.length}</span>
        {g.status === "proposed" && <span className="text-charcoal/60">· ينتهي {dateAr(g.expires_at, true)}</span>}</div>

      <Card className="mt-6 p-5">
        <ol>
          {g.members.map((m, i) => (
            <li key={m.user_id}>
              <div className={`flex items-center gap-3 rounded-xl p-3 ${m.user_id === actor.id ? "bg-brand-50 ring-1 ring-brand/30" : "bg-ivory"}`}>
                {m.gives_image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.gives_image} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="h-14 w-14 rounded-lg bg-mist" />}
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-bold">{m.user_id === actor.id ? "أنت" : m.name}</p>
                  <p>يعطي <Link href={`/products/${m.gives_id}`} className="font-semibold text-brand">{m.gives_title}</Link> ({lyd(m.gives_value)})</p>
                  <p>ويحصل على <Link href={`/products/${m.receives_id}`} className="font-semibold text-brand">{m.receives_title}</Link> من {m.receives_from} ({lyd(m.receives_value)})</p>
                </div>
                <span className="shrink-0" title={m.status}>{m.status === "accepted" ? <CheckCircle2 className="h-6 w-6 text-brand" aria-label="وافق" /> : m.status === "rejected" ? <XCircle className="h-6 w-6 text-red-600" aria-label="رفض" /> : <Circle className="h-6 w-6 text-charcoal/30" aria-label="بانتظار الرد" />}</span>
              </div>
              {i < g.members.length - 1 && <ArrowDown className="mx-auto my-1 h-4 w-4 text-gold" aria-hidden />}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-charcoal/55">القيم تقديرية للمطابقة فقط. أي فرق قيمة هو اتفاق اختياري ومباشر بين الأطراف ولا تنفذه المنصة.</p>
      </Card>

      {g.status === "proposed" && me?.status === "pending" && (
        <div className="mt-6 flex flex-wrap gap-2">
          <form action={respondCircleAction}><input type="hidden" name="groupId" value={g.id} /><input type="hidden" name="accept" value="1" />
            <ConfirmSubmit size="lg" title="الموافقة على الدائرة؟" body="سيُحجز عنصرك لهذه الدائرة عند موافقة الجميع، وتُنشأ عملية تبادل واحدة تربط كل الأطراف." confirmText="أوافق"><CheckCircle2 className="h-5 w-5" />أوافق على المشاركة</ConfirmSubmit></form>
          <form action={respondCircleAction}><input type="hidden" name="groupId" value={g.id} /><input type="hidden" name="accept" value="0" />
            <ConfirmSubmit size="lg" variant="ghost" danger title="رفض المشاركة؟" body="رفض أي طرف يلغي الدائرة لجميع المشاركين." confirmText="رفض"><XCircle className="h-5 w-5" />أعتذر</ConfirmSubmit></form>
        </div>
      )}
      {g.status === "proposed" && me?.status === "accepted" && (
        <div className="mt-6 space-y-3"><Alert tone="info">سجّلنا موافقتك. بانتظار باقي الأطراف — سنشعرك فور اكتمال الموافقات.</Alert>
          <form action={cancelCircleAction}><input type="hidden" name="groupId" value={g.id} /><ConfirmSubmit variant="ghost" danger title="إلغاء الدائرة؟" body="سيتم إلغاؤها لجميع الأطراف." confirmText="إلغاء الدائرة">إلغاء الدائرة</ConfirmSubmit></form></div>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        {g.transaction_id && <LinkButton href={`/transactions/${g.transaction_id}`} size="lg">انتقل إلى عملية التبادل</LinkButton>}
        {g.conversation_id && <Link href={`/messages/${g.conversation_id}`} className={btn("outline", "lg")}><MessageCircle className="h-5 w-5" />محادثة الدائرة</Link>}
      </div>
    </div>
  );
}
