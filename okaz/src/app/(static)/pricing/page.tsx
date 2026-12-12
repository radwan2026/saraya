import { Check } from "lucide-react";
import { guest } from "@/server/db";
import { listPlans } from "@/server/services/monetization";
import { LinkButton } from "@/components/ui";
import { lyd } from "@/lib/format";
export const metadata = { title: "الأسعار" };
export const dynamic = "force-dynamic";
export default async function Pricing() {
  const plans = await guest((q) => listPlans(q));
  const per = (d: number) => (d === 7 ? "أسبوع" : d === 30 ? "شهر" : `${d} يوماً`);
  return (
    <>
      <h1 className="text-3xl font-bold text-emerald-deep">الأسعار</h1>
      <p className="text-lg">التبادل في عكاظ <b>مجاني بالكامل</b> وبدون عمولة. تدفع فقط إذا أردت خدمات إضافية:</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {plans.map((p) => (
          <div key={p.code} className="rounded-2xl bg-white p-5 shadow-card">
            <h2 className="font-bold">{p.name_ar}</h2>
            <p className="my-1 text-3xl font-bold text-brand">{lyd(p.price)} <span className="text-sm font-normal text-charcoal/55">/ {per(p.duration_days)}</span></p>
            <ul className="space-y-1 text-sm">{p.features.map((f) => <li key={f} className="flex gap-2"><Check className="h-4 w-4 text-brand" />{f}</li>)}</ul>
          </div>
        ))}
      </div>
      <p className="rounded-xl bg-gold/15 p-4 text-sm">الدفع حالياً يدوي (تحويل بنكي أو نقداً) ويُفعّل بعد تأكيد الفريق. لا توجد بوابة دفع إلكتروني في النسخة التجريبية.</p>
      <LinkButton href="/dashboard/listings">ميّز أحد عروضك</LinkButton>
    </>
  );
}
