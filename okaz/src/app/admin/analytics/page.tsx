import { load } from "@/server/web";
import { reportsAnalytics } from "@/server/services/admin";
import { PageHeader, Card } from "@/components/ui";
import { TX_STATUS, lyd } from "@/lib/format";
import { requireStaffPerm } from "../_lib";

function Bars({ rows, value, label, color = "bg-brand" }: { rows: Record<string, unknown>[]; value: string; label: string; color?: string }) {
  const max = Math.max(1, ...rows.map((r) => Number(r[value])));
  return (
    <ul className="space-y-2">{rows.map((r, i) => (
      <li key={i} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-sm">
        <span className="truncate">{String(r[label])}</span>
        <span className="h-3 overflow-hidden rounded-full bg-mist"><span className={`block h-full rounded-full ${color}`} style={{ width: `${(Number(r[value]) / max) * 100}%` }} /></span>
        <span className="text-end font-semibold tabular-nums">{Number(r[value])}</span>
      </li>))}</ul>
  );
}
export default async function Analytics() {
  await requireStaffPerm("analytics.view");
  const a = await load((q) => reportsAnalytics(q));
  return (
    <>
      <PageHeader title="التقارير والتحليلات" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="mb-4 font-bold">العروض النشطة حسب التصنيف</h2><Bars rows={a.byCategory} value="products" label="name" /></Card>
        <Card className="p-5"><h2 className="mb-4 font-bold">التبادلات المكتملة حسب التصنيف</h2><Bars rows={a.byCategory} value="completed" label="name" color="bg-gold" /></Card>
        <Card className="p-5"><h2 className="mb-4 font-bold">العروض النشطة حسب المدينة</h2><Bars rows={a.byCity} value="products" label="name" /></Card>
        <Card className="p-5"><h2 className="mb-4 font-bold">المستخدمون حسب المدينة</h2><Bars rows={a.byCity} value="users" label="name" color="bg-emerald-deep" /></Card>
        <Card className="p-5"><h2 className="mb-4 font-bold">العمليات حسب الحالة</h2><Bars rows={a.txByStatus.map((t) => ({ ...t, status: TX_STATUS[t.status]?.[0] ?? t.status }))} value="n" label="status" color="bg-gold-dark" /></Card>
        <Card className="p-5"><h2 className="mb-4 font-bold">الإيرادات المؤكدة شهرياً (مدفوعات يدوية)</h2>
          {a.revenueByMonth.length === 0 ? <p className="text-sm text-charcoal/50">لا توجد إيرادات مؤكدة بعد</p> :
            <ul className="space-y-1 text-sm">{a.revenueByMonth.map((r) => <li key={r.month} className="flex justify-between border-b border-mist py-1.5"><span dir="ltr">{r.month}</span><b>{lyd(r.total)}</b></li>)}</ul>}</Card>
      </div>
    </>
  );
}
