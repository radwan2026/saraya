import Link from "next/link";
import { ArrowLeft, CalendarClock, MapPin, CheckCircle2, Circle, MessageCircle, ShieldAlert, Coins } from "lucide-react";
import type { TxDetail } from "@/server/services/transactions";
import { Card, StatusBadge, Avatar, Alert, btn, cx } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { agreeScheduleAction, confirmDeliveryAction } from "@/app/actions/exchange";
import { startChatAction } from "@/app/actions/social";
import { TX_STATUS, TX_EVENT_LABEL, lyd, dateAr } from "@/lib/format";
import { ScheduleForm, ReasonForm, ReviewForm, ResolveForm } from "./TxForms";

const FLOW = ["accepted", "scheduled", "inspection", "completed"];

export function TxView({ t, me, cities, adminMode, conversationId }: { t: TxDetail; me: string; cities: { id: number; name_ar: string }[]; adminMode?: boolean; conversationId?: string | null }) {
  const mine = t.parties.find((p) => p.user_id === me);
  const isParty = !!mine;
  const name = (id: string) => t.parties.find((p) => p.user_id === id)?.name ?? "";
  const stepIdx = FLOW.indexOf(t.status);
  const open = ["accepted", "scheduled", "inspection"].includes(t.status);
  const others = t.parties.filter((p) => p.user_id !== me);
  const local = (d: Date | null) => (d ? new Date(new Date(d).getTime() + 2 * 3600_000).toISOString().slice(0, 16) : undefined); // Africa/Tripoli = UTC+2
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-charcoal/55">{t.group_id ? "عملية دائرة عكاظ" : "عملية تبادل"} · <span dir="ltr">{t.code}</span></p>
          <h1 className="text-2xl font-bold text-emerald-deep">تفاصيل عملية التبادل</h1>
          <div className="mt-2"><StatusBadge map={TX_STATUS} status={t.status} /></div>
        </div>
        {isParty && others.length === 1 && (
          <form action={startChatAction}><input type="hidden" name="userId" value={others[0].user_id} /><input type="hidden" name="transactionId" value={t.id} />
            <button className={btn("outline")}><MessageCircle className="h-4 w-4" />محادثة العملية</button></form>
        )}
        {isParty && conversationId && <Link href={`/messages/${conversationId}`} className={btn("outline")}><MessageCircle className="h-4 w-4" />محادثة الدائرة</Link>}
      </div>

      {/* progress */}
      {!["cancelled", "disputed", "expired"].includes(t.status) && (
        <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="مراحل العملية">
          {["الاتفاق", "تحديد الموعد", "التسليم والفحص", "مكتملة"].map((l, i) => (
            <li key={l} className="text-center">
              <div className={cx("mx-auto h-1.5 rounded-full", i <= stepIdx ? "bg-brand" : "bg-mist")} />
              <span className={cx("mt-1.5 block text-xs font-semibold", i <= stepIdx ? "text-brand" : "text-charcoal/45")}>{l}</span>
            </li>
          ))}
        </ol>
      )}
      {t.status === "disputed" && <Alert tone="error" className="mb-4"><ShieldAlert className="me-1 inline h-4 w-4" />العملية قيد مراجعة فريق عكاظ بسبب نزاع: {t.dispute_reason}</Alert>}
      {t.status === "cancelled" && <Alert tone="warn" className="mb-4">أُلغيت العملية: {t.cancel_reason ?? t.resolution_note}</Alert>}
      {t.resolution_note && t.status !== "cancelled" && <Alert tone="info" className="mb-4">قرار الإدارة: {t.resolution_note}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 font-bold">ما يتم تبادله</h2>
            <ul className="space-y-2">
              {t.items.map((i) => (
                <li key={i.product_id} className="flex items-center gap-3 rounded-xl bg-ivory p-2.5">
                  {i.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={i.image_url} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="h-14 w-14 rounded-lg bg-mist" />}
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${i.product_id}`} className="block truncate font-semibold hover:text-brand">{i.title_snapshot}</Link>
                    <p className="flex flex-wrap items-center gap-1 text-xs text-charcoal/60">{name(i.from_user_id)} <ArrowLeft className="h-3 w-3" /> {name(i.to_user_id)} · {lyd(i.value_snapshot)}</p>
                  </div>
                </li>
              ))}
            </ul>
            {Number(t.cash_difference) > 0 && <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-gold-light/40 px-3 py-2 text-sm"><Coins className="h-4 w-4 text-gold-dark" />فرق قيمة متفق عليه: <b>{lyd(t.cash_difference)}</b> يدفعه {t.cash_payer_name} مباشرة عند التسليم (لا تعالجه المنصة).</p>}
            {t.agreement?.terms && <p className="mt-3 text-sm"><b>الشروط:</b> {t.agreement.terms}</p>}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-bold"><CalendarClock className="h-4 w-4 text-gold-dark" />موعد ومكان التسليم</h2>
            {t.meeting_at ? (
              <div className="mb-4 rounded-xl bg-brand-50 p-4">
                <p className="font-bold text-emerald-deep">{dateAr(t.meeting_at, true)}</p>
                <p className="mt-1 flex items-center gap-1 text-sm"><MapPin className="h-4 w-4" />{t.meeting_place}{t.meeting_city ? ` — ${t.meeting_city}` : ""}</p>
                <p className="mt-1 text-xs text-charcoal/60">اقترحه {name(t.meeting_proposed_by ?? "")}</p>
                <ul className="mt-3 flex flex-wrap gap-3 text-sm">
                  {t.parties.map((p) => <li key={p.user_id} className="flex items-center gap-1">{p.schedule_agreed_at ? <CheckCircle2 className="h-4 w-4 text-brand" /> : <Circle className="h-4 w-4 text-charcoal/30" />}{p.name}</li>)}
                </ul>
              </div>
            ) : <p className="mb-4 text-sm text-charcoal/60">لم يُقترح موعد بعد. اقترح موعداً ومكاناً مناسبين لجميع الأطراف.</p>}
            {isParty && t.meeting_at && !mine!.schedule_agreed_at && ["accepted", "scheduled"].includes(t.status) && (
              <form action={agreeScheduleAction} className="mb-4"><input type="hidden" name="transactionId" value={t.id} /><ConfirmSubmit title="الموافقة على الموعد؟" confirmText="موافق">أوافق على هذا الموعد</ConfirmSubmit></form>
            )}
            {isParty && ["accepted", "scheduled"].includes(t.status) && !t.parties.some((p) => p.delivery_confirmed_at) && (
              <details className="rounded-xl border border-mist p-3" open={!t.meeting_at}>
                <summary className="cursor-pointer text-sm font-semibold text-brand">{t.meeting_at ? "اقتراح موعد مختلف" : "اقتراح موعد"}</summary>
                <div className="mt-3"><ScheduleForm txId={t.id} cities={cities} defaults={{ at: local(t.meeting_at), place: t.meeting_place ?? "", city: t.meeting_city_id }} /></div>
              </details>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-bold">تأكيد التسليم والاستلام</h2>
            <p className="mb-3 text-sm text-charcoal/60">لا تكتمل العملية إلا بعد أن يؤكد <b>جميع الأطراف</b> أنهم سلّموا واستلموا كما اتُّفق. افحص العنصر جيداً قبل التأكيد.</p>
            <ul className="mb-4 space-y-1.5">
              {t.parties.map((p) => <li key={p.user_id} className="flex items-center gap-2 text-sm">{p.delivery_confirmed_at ? <CheckCircle2 className="h-4 w-4 text-brand" /> : <Circle className="h-4 w-4 text-charcoal/30" />}{p.name}{p.delivery_confirmed_at && <span className="text-xs text-charcoal/50">— {dateAr(p.delivery_confirmed_at, true)}</span>}</li>)}
            </ul>
            {isParty && !mine!.delivery_confirmed_at && ["scheduled", "inspection"].includes(t.status) && (
              <form action={confirmDeliveryAction}><input type="hidden" name="transactionId" value={t.id} />
                <ConfirmSubmit size="lg" title="تأكيد التسليم والاستلام؟" body="أؤكد أنني سلّمت ما عليّ واستلمت ما اتُّفق عليه بحالة مطابقة للوصف. لا يمكن التراجع عن هذا التأكيد." confirmText="نعم، أؤكد"><CheckCircle2 className="h-5 w-5" />أكّدت التسليم والاستلام</ConfirmSubmit></form>
            )}
            {isParty && t.status === "accepted" && <p className="text-xs text-charcoal/50">يُتاح التأكيد بعد اتفاق جميع الأطراف على الموعد.</p>}
          </Card>

          {isParty && t.status === "completed" && others.filter((o) => !t.my_reviews.includes(o.user_id)).map((o) => <ReviewForm key={o.user_id} txId={t.id} revieweeId={o.user_id} name={o.name} />)}

          {isParty && open && (
            <div className="flex flex-wrap gap-2">
              {!t.parties.some((p) => p.delivery_confirmed_at) && <ReasonForm txId={t.id} kind="cancel" />}
              <ReasonForm txId={t.id} kind="dispute" />
            </div>
          )}
          {adminMode && t.status === "disputed" && <Card className="border-red-200 p-5"><h2 className="mb-3 font-bold text-red-700">قرار الإدارة في النزاع</h2><ResolveForm txId={t.id} /></Card>}
        </div>

        <aside className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 font-bold">الأطراف</h2>
            <ul className="space-y-3">{t.parties.map((p) => <li key={p.user_id}><Link href={`/users/${p.user_id}`} className="flex items-center gap-3 hover:text-brand"><Avatar name={p.name} src={p.avatar_url} size={36} /><span className="font-semibold">{p.name}{p.user_id === me && " (أنت)"}</span></Link></li>)}</ul>
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-bold">السجل الزمني</h2>
            <ol className="space-y-3 border-s-2 border-gold/40 ps-4">
              {t.events.map((e) => (
                <li key={e.id} className="text-sm">
                  <p className="font-semibold">{TX_EVENT_LABEL[e.type] ?? e.type}</p>
                  <p className="text-xs text-charcoal/55">{e.actor_name ?? "النظام"} · {dateAr(e.created_at, true)}</p>
                  {typeof e.data?.reason === "string" && <p className="text-xs text-charcoal/70">«{e.data.reason}»</p>}
                  {typeof e.data?.note === "string" && <p className="text-xs text-charcoal/70">«{e.data.note}»</p>}
                </li>
              ))}
            </ol>
          </Card>
          <Alert tone="info">نصائح الأمان: قابل الطرف الآخر في مكان عام، افحص العنصر قبل التأكيد، ولا تُرسل أي مبالغ مسبقاً.</Alert>
        </aside>
      </div>
    </div>
  );
}
