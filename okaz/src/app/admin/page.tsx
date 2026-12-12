import Link from "next/link";
import { load } from "@/server/web";
import { dashboardStats } from "@/server/services/admin";
import { PageHeader, Card } from "@/components/ui";
import { lyd, num } from "@/lib/format";
import { requireStaffPerm } from "./_lib";

export default async function AdminHome() {
  await requireStaffPerm();
  const s = await load((q) => dashboardStats(q));
  const tiles: [string, number | string, string?][] = [
    ["إجمالي المستخدمين", num(s.users_total), "/admin/users"], ["نشطون (30 يوماً)", num(s.users_active)], ["جدد هذا الأسبوع", num(s.users_new_week)],
    ["منتجات وخدمات نشطة", num(s.products_active), "/admin/products"], ["بانتظار المراجعة", num(s.products_pending), "/admin/products?status=pending_review"],
    ["عروض التبادل", num(s.offers_total), "/admin/offers"], ["نسبة قبول العروض", `${s.completionRate}%`],
    ["عمليات التبادل", num(s.tx_total), "/admin/transactions"], ["عمليات مكتملة", num(s.tx_completed)], ["نزاعات مفتوحة", num(s.tx_disputed), "/admin/transactions?status=disputed"],
    ["دوائر عكاظ", num(s.circles_total), "/admin/circles"], ["المتاجر", num(s.stores_total), "/admin/businesses"], ["طلبات توثيق", num(s.stores_pending), "/admin/businesses?status=pending"],
    ["بلاغات مفتوحة", num(s.reports_open), "/admin/reports"], ["مدفوعات بانتظار التأكيد", num(s.payments_pending), "/admin/payments?status=pending"], ["إيرادات مؤكدة (يدوياً)", lyd(s.revenue_confirmed), "/admin/analytics"],
  ];
  const max = Math.max(1, ...s.growth.map((g) => Math.max(g.users, g.products)));
  return (
    <>
      <PageHeader title="نظرة عامة" subtitle="مؤشرات مباشرة من قاعدة البيانات" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([l, v, href]) => {
          const inner = <><p className="text-2xl font-bold text-emerald-deep">{v}</p><p className="text-sm text-charcoal/60">{l}</p></>;
          return href ? <Link key={l} href={href} className="rounded-2xl bg-white p-4 shadow-card hover:shadow-lift">{inner}</Link> : <div key={l} className="rounded-2xl bg-white p-4 shadow-card">{inner}</div>;
        })}
      </div>
      <Card className="mt-6 p-5">
        <h2 className="mb-1 font-bold">النمو — آخر 14 يوماً</h2>
        <p className="mb-4 flex gap-4 text-xs text-charcoal/60"><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-brand" />مستخدمون جدد</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-gold" />عروض منشورة</span></p>
        <div className="flex h-40 items-end gap-1.5" role="img" aria-label="مخطط النمو اليومي">
          {s.growth.map((g) => (
            <div key={g.day} className="flex flex-1 flex-col items-center gap-1" title={`${g.day}: ${g.users} مستخدم، ${g.products} عرض`}>
              <div className="flex h-32 w-full items-end justify-center gap-0.5">
                <div className="w-1/2 rounded-t bg-brand" style={{ height: `${(g.users / max) * 100}%` }} />
                <div className="w-1/2 rounded-t bg-gold" style={{ height: `${(g.products / max) * 100}%` }} />
              </div>
              <span className="text-[0.6rem] text-charcoal/50" dir="ltr">{g.day}</span>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
