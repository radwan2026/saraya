import Link from "next/link";
import { BadgeCheck, Clock, ExternalLink, Trash2 } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { myStores, listMembers, storeStats } from "@/server/services/stores";
import { listCities } from "@/server/services/taxonomy";
import { listPlans } from "@/server/services/monetization";
import { Card, PageHeader, Badge, Alert, btn } from "@/components/ui";
import { SubmitButton, ConfirmSubmit } from "@/components/ui/client";
import { requestVerificationAction, removeMemberAction } from "@/app/actions/stores";
import { StoreForm, MemberForm, PlanForm } from "./Forms";

export const metadata = { title: "متجري" };
export default async function MyStore() {
  const actor = await requireUser();
  const d = await load(async (q) => {
    const stores = await myStores(q, actor);
    const s = stores[0];
    return { s, cities: await listCities(q), members: s ? await listMembers(q, s.id) : [], stats: s ? await storeStats(q, s.id) : null,
      plans: (await listPlans(q)).filter((p) => p.kind !== "featured") };
  });
  if (!d.s) return (
    <>
      <PageHeader title="أنشئ متجرك في عكاظ" subtitle="للتجار والشركات: صفحة متجر، فريق عمل، إحصائيات، واستقبال عروض B2B." />
      <Card className="p-6"><StoreForm cities={d.cities} /></Card>
    </>
  );
  const { s } = d;
  const isOwner = s.my_role === "owner";
  return (
    <>
      <PageHeader title={s.name} subtitle={<span className="flex flex-wrap items-center gap-2">{s.kind === "company" ? "شركة" : "متجر"} · دورك: {s.my_role === "owner" ? "المالك" : s.my_role === "manager" ? "مدير" : "موظف"}
        {s.verification_status === "verified" && <Badge tone="green"><BadgeCheck className="h-3 w-3" />موثق</Badge>}
        {s.verification_status === "pending" && <Badge tone="gold"><Clock className="h-3 w-3" />التوثيق قيد المراجعة</Badge>}
        {s.plan_name && <Badge tone="dark">{s.plan_name}</Badge>}</span>}
        actions={<Link href={`/stores/${s.slug}`} className={btn("outline")}><ExternalLink className="h-4 w-4" />صفحة المتجر</Link>} />
      {d.stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[["عروض نشطة", d.stats.active], ["مشاهدات", d.stats.views], ["عروض تبادل معلقة", d.stats.offers_pending], ["تبادلات مكتملة", d.stats.completed]].map(([l, v]) => (
            <div key={l} className="rounded-2xl bg-white p-4 shadow-card"><p className="text-2xl font-bold text-emerald-deep">{v}</p><p className="text-sm text-charcoal/60">{l}</p></div>))}
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card className="p-5"><h2 className="mb-4 font-bold">بيانات المتجر</h2>{s.my_role === "staff" ? <p className="text-sm text-charcoal/60">صلاحيتك عرض فقط.</p> : <StoreForm store={s} cities={d.cities} />}</Card>
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-2 font-bold">التوثيق التجاري</h2>
            {s.verification_status === "verified" ? <Alert tone="success">متجرك موثق بعد مراجعة إدارية للسجل التجاري.</Alert>
              : s.verification_status === "pending" ? <Alert tone="info">طلبك قيد المراجعة.</Alert>
              : <>{s.verification_status === "rejected" && <Alert tone="error" className="mb-3">رُفض الطلب السابق: {s.verification_note}</Alert>}
                <p className="mb-3 text-sm text-charcoal/65">شارة «موثق» تُمنح فقط بعد تحقق إداري من السجل التجاري.</p>
                {isOwner && <form action={requestVerificationAction}><input type="hidden" name="businessId" value={s.id} /><SubmitButton variant="subtle">طلب التوثيق</SubmitButton></form>}</>}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 font-bold">فريق العمل</h2>
            <ul className="mb-4 space-y-2">{d.members.map((m) => (
              <li key={m.user_id} className="flex items-center justify-between rounded-xl bg-ivory px-3 py-2 text-sm">
                <span><b>{m.name}</b> · {m.role === "owner" ? "المالك" : m.role === "manager" ? "مدير" : "موظف"}</span>
                {isOwner && m.role !== "owner" && <form action={removeMemberAction}><input type="hidden" name="businessId" value={s.id} /><input type="hidden" name="userId" value={m.user_id} />
                  <ConfirmSubmit variant="ghost" size="sm" danger title={`إزالة ${m.name} من الفريق؟`} confirmText="إزالة"><Trash2 className="h-4 w-4" /><span className="sr-only">إزالة</span></ConfirmSubmit></form>}
              </li>))}</ul>
            {isOwner && <MemberForm businessId={s.id} />}
            <p className="mt-3 text-xs text-charcoal/55">المدير يستطيع نشر وتعديل عروض المتجر. الموظف للاطلاع فقط.</p>
          </Card>
        </div>
      </div>
      {isOwner && <Card className="mt-6 p-5"><h2 className="mb-4 font-bold">باقات المتاجر</h2><PlanForm businessId={s.id} plans={d.plans} /></Card>}
    </>
  );
}
