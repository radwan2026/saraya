import Link from "next/link";
import { RefreshCcw, Users, ArrowDown, Info, X, Sparkles } from "lucide-react";
import { getActor } from "@/server/auth/session";
import { load } from "@/server/web";
import { listProposals, listGroups, suggestionsFor } from "@/server/services/circles";
import { Card, Badge, Empty, LinkButton, PageHeader, StatusBadge, Alert, btn } from "@/components/ui";
import { SubmitButton, ConfirmSubmit } from "@/components/ui/client";
import { refreshCirclesAction, startCircleAction, dismissProposalAction } from "@/app/actions/exchange";
import { GROUP_STATUS, lyd, timeAgo } from "@/lib/format";

export const metadata = { title: "دائرة عكاظ" };

export default async function Circles() {
  const actor = await getActor();
  if (!actor) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center">
        <h1 className="text-3xl font-bold text-emerald-deep">دائرة عكاظ ⭕</h1>
        <p className="mt-4 leading-8 text-charcoal/70">نظام يقترح سلاسل تبادل بين 3 أطراف أو أكثر، بحيث يحصل كل طرف على ما يحتاجه مقابل تقديم ما يملكه. لا تُعتمد الدائرة إلا بموافقة جميع المشاركين.</p>
        <Explainer />
        <LinkButton href="/login?next=/circles" size="lg" className="mt-8">سجّل الدخول لاكتشاف دوائرك</LinkButton>
      </div>
    );
  }
  const d = await load(async (q) => ({ proposals: await listProposals(q, actor), groups: await listGroups(q, actor), direct: await suggestionsFor(q, actor, 6) }));
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <PageHeader title="دائرة عكاظ ⭕" subtitle="سلاسل تبادل ذكية بين عدة أطراف — مبنية على ما تريده مقابل عروضك"
        actions={<form action={refreshCirclesAction}><SubmitButton pendingText="جارٍ البحث…"><RefreshCcw className="h-4 w-4" />ابحث عن دوائر جديدة</SubmitButton></form>} />
      <details className="mb-6 rounded-2xl bg-white p-4 shadow-card"><summary className="flex cursor-pointer items-center gap-2 font-semibold"><Info className="h-4 w-4 text-brand" />كيف تعمل المطابقة؟</summary><Explainer /></details>

      {d.groups.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-3 text-lg font-bold">دوائري</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {d.groups.map((g) => (
              <Link key={g.id} href={`/circles/${g.id}`} className="rounded-2xl border border-mist bg-white p-4 shadow-card hover:border-brand/40">
                <div className="flex items-center justify-between"><span className="flex items-center gap-1.5 font-bold"><Users className="h-4 w-4 text-brand" />دائرة من {g.size} أطراف</span><StatusBadge map={GROUP_STATUS} status={g.status} /></div>
                <p className="mt-2 line-clamp-1 text-sm text-charcoal/65">{g.titles.join(" ← ")}</p>
                <p className="mt-1 text-xs text-charcoal/50">{timeAgo(g.created_at)} · ردّك: {g.my_status === "accepted" ? "موافق" : g.my_status === "rejected" ? "رافض" : "بانتظار ردك"}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-lg font-bold">دوائر مقترحة لك</h2>
        {d.proposals.length === 0 ? (
          <Empty title="لا توجد دوائر مقترحة حالياً" body="اضغط «ابحث عن دوائر جديدة». تأكد أن عروضك تحدد ما تريده وتقبل التبادل متعدد الأطراف."
            action={<LinkButton href="/dashboard/listings" variant="outline">راجع عروضي</LinkButton>} />
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {d.proposals.map((p) => (
              <Card key={p.id} className={`p-5 ${p.valid ? "" : "opacity-60"}`}>
                <div className="mb-4 flex items-center justify-between">
                  <span className="flex items-center gap-2 font-bold"><Users className="h-4 w-4 text-brand" />{p.explanation.members.length} أطراف</span>
                  <Badge tone={p.score >= 70 ? "green" : "gold"}>درجة التوافق {Math.round(p.score)}٪</Badge>
                </div>
                <ol className="space-y-2">
                  {p.explanation.members.map((m, i) => (
                    <li key={m.userId}>
                      <div className={`rounded-xl p-3 ${m.userId === actor.id ? "bg-brand-50 ring-1 ring-brand/30" : "bg-ivory"}`}>
                        <p className="text-sm"><b>{m.userId === actor.id ? "أنت" : m.userName}</b> يعطي «{m.gives.title}» <span className="text-charcoal/50">({lyd(m.gives.value)})</span></p>
                        <p className="text-sm">ويحصل على «<b>{m.receives.title}</b>» <span className="text-charcoal/50">({lyd(m.receives.value)})</span></p>
                        <p className="mt-1 text-xs text-brand">{m.reasons.slice(0, 2).join(" · ")}</p>
                        {Math.abs(m.valueGap) > 0 && <p className="text-xs text-gold-dark">فرق تقديري: {m.valueGap > 0 ? "+" : "−"}{lyd(Math.abs(m.valueGap))} (إرشادي فقط)</p>}
                      </div>
                      {i < p.explanation.members.length - 1 && <ArrowDown className="mx-auto my-1 h-4 w-4 text-gold" aria-hidden />}
                    </li>
                  ))}
                </ol>
                {!p.valid && <Alert tone="warn" className="mt-3">لم تعد كل العناصر متاحة لهذه الدائرة.</Alert>}
                <div className="mt-4 flex gap-2">
                  {p.valid && <form action={startCircleAction} className="flex-1"><input type="hidden" name="id" value={p.id} />
                    <ConfirmSubmit className="w-full" title="إرسال اقتراح الدائرة؟" body="سيصل الاقتراح لجميع الأطراف ولن تُعتمد الدائرة إلا بموافقتهم جميعاً. ستُسجَّل موافقتك تلقائياً." confirmText="إرسال">
                      <Sparkles className="h-4 w-4" />اقترح الدائرة على الأطراف</ConfirmSubmit></form>}
                  <form action={dismissProposalAction}><input type="hidden" name="id" value={p.id} /><button className={btn("ghost")} aria-label="تجاهل الاقتراح"><X className="h-4 w-4" />تجاهل</button></form>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {d.direct.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-bold">قد يناسبك أيضاً — تبادل مباشر</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {d.direct.map((s) => (
              <Link key={s.theirs.id} href={`/products/${s.theirs.id}`} className="rounded-2xl border border-mist bg-white p-4 hover:border-brand/40">
                <p className="flex items-center justify-between font-bold">{s.theirs.title}{s.mutual && <Badge tone="green">تطابق متبادل</Badge>}</p>
                <p className="text-sm text-charcoal/60">مقابل «{s.mine.title}» · {s.theirs.ownerName}</p>
                <p className="mt-1 text-xs text-brand">{s.reasons.slice(0, 3).join(" · ")}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Explainer() {
  return (
    <div className="mt-4 grid gap-3 text-start text-sm leading-7 text-charcoal/75 md:grid-cols-3">
      <p className="rounded-xl bg-ivory p-3"><b>1. الحاجة أولاً:</b> نربط العروض فقط إذا كان العنصر يطابق ما حدده صاحبه (التصنيف أو الكلمات) — تشابه السعر وحده لا يكفي.</p>
      <p className="rounded-xl bg-ivory p-3"><b>2. عوامل مساعدة:</b> نفس المدينة، تقارب القيم التقديرية، وحالة العنصر ترفع درجة التوافق — ونعرض لك السبب دائماً.</p>
      <p className="rounded-xl bg-ivory p-3"><b>3. موافقة الجميع:</b> الدائرة لا تُعتمد إلا بموافقة كل الأطراف، ثم تصبح عملية واحدة لا تكتمل إلا بتأكيد الجميع للتسليم.</p>
    </div>
  );
}
