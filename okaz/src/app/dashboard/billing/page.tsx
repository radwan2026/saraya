import { requireUser, load } from "@/server/web";
import { myPayments } from "@/server/services/monetization";
import { Alert, Empty, PageHeader, StatusBadge } from "@/components/ui";
import { lyd, dateAr } from "@/lib/format";
export const metadata = { title: "المدفوعات" };
const PS: Record<string, [string, string]> = { pending: ["بانتظار التأكيد", "gold"], confirmed: ["مؤكد", "green"], rejected: ["مرفوض", "red"], refunded: ["مسترد", "gray"] };
export default async function Billing() {
  const actor = await requireUser();
  const items = await load((q) => myPayments(q, actor));
  return (
    <>
      <PageHeader title="الباقات والمدفوعات" subtitle="مدفوعات خدمات المنصة فقط (التمييز والاشتراكات). التبادل الأساسي مجاني." />
      <Alert tone="info" className="mb-5">لا توجد بوابة دفع إلكتروني مفعّلة حالياً. لإتمام الدفع: حوّل المبلغ أو ادفعه نقداً لفريق عكاظ مع ذكر رقم الطلب، وسيُفعّل بعد التأكيد يدوياً.</Alert>
      {items.length === 0 ? <Empty title="لا توجد مدفوعات" /> : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-card"><table className="w-full text-sm">
          <thead className="bg-ivory text-start text-charcoal/60"><tr><th className="p-3 text-start">رقم الطلب</th><th className="p-3 text-start">الخدمة</th><th className="p-3 text-start">المبلغ</th><th className="p-3 text-start">الحالة</th><th className="p-3 text-start">التاريخ</th></tr></thead>
          <tbody>{items.map((p) => <tr key={p.id} className="border-t border-mist"><td className="p-3 font-mono text-xs" dir="ltr">{p.id.slice(0, 8)}</td><td className="p-3">{p.note}</td><td className="p-3 font-bold">{lyd(p.amount)}</td><td className="p-3"><StatusBadge map={PS} status={p.status} /></td><td className="p-3">{dateAr(p.created_at)}</td></tr>)}</tbody>
        </table></div>
      )}
    </>
  );
}
