import { load } from "@/server/web";
import { adminPayments } from "@/server/services/admin";
import { confirmPaymentAction, rejectPaymentAction } from "@/app/actions/admin";
import { PageHeader, Badge, Tabs, Select, Input, Alert } from "@/components/ui";
import { lyd, dateAr } from "@/lib/format";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm, Table, Td } from "../_lib";

const PS: Record<string, [string, string]> = { pending: ["بانتظار التأكيد", "gold"], confirmed: ["مؤكد", "green"], rejected: ["مرفوض", "red"], refunded: ["مسترد", "gray"] };
const M: Record<string, string> = { manual: "يدوي", bank_transfer: "تحويل بنكي", cash: "نقداً" };
export default async function AdminPayments({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaffPerm("payments.manage");
  const { status } = await searchParams;
  const rows = await load((q) => adminPayments(q, status));
  return (
    <>
      <PageHeader title="مدفوعات خدمات المنصة" />
      <Alert tone="warn" className="mb-4">جميع المدفوعات مسجلة يدوياً وغير معالجة إلكترونياً. أكّد الدفع فقط بعد استلام المبلغ فعلياً. لا توجد محفظة أو أرصدة داخلية.</Alert>
      <Tabs active={status ? `/admin/payments?status=${status}` : "/admin/payments"} items={[{ href: "/admin/payments", label: "الكل" }, ...Object.entries(PS).map(([k, [l]]) => ({ href: `/admin/payments?status=${k}`, label: l }))]} />
      <Table head={["الطلب", "المستخدم", "المبلغ", "الحالة", "المعالجة", "إجراء"]} empty={!rows.length}>
        {rows.map((p) => (
          <tr key={p.id}>
            <Td><span className="font-mono text-xs" dir="ltr">{p.id.slice(0, 8)}</span><p className="text-sm">{p.note}</p><p className="text-xs text-charcoal/50">{dateAr(p.created_at, true)}</p></Td>
            <Td>{p.user_name}</Td><Td className="font-bold">{lyd(p.amount)}</Td>
            <Td><Badge tone={PS[p.status][1]}>{PS[p.status][0]}</Badge>{p.status === "confirmed" && <p className="text-xs text-charcoal/60">{M[p.method] ?? p.method}{p.provider_ref && ` · ${p.provider_ref}`}</p>}</Td>
            <Td><Badge tone="gray">{p.is_electronically_processed ? "إلكتروني" : "غير معالج إلكترونياً"}</Badge></Td>
            <Td>{p.status === "pending" && (
              <div className="space-y-2">
                <ActionForm action={confirmPaymentAction} submit="تأكيد الاستلام" className="flex flex-wrap items-center gap-1">
                  <input type="hidden" name="paymentId" value={p.id} />
                  <Select name="method" className="!h-9 w-28 text-xs" aria-label="طريقة الدفع"><option value="bank_transfer">تحويل بنكي</option><option value="cash">نقداً</option><option value="manual">أخرى</option></Select>
                  <Input name="providerRef" placeholder="رقم الإيصال" className="!h-9 w-28 text-xs" aria-label="مرجع" />
                </ActionForm>
                <form action={rejectPaymentAction} className="flex gap-1"><input type="hidden" name="paymentId" value={p.id} />
                  <input name="note" required placeholder="سبب الرفض" className="h-9 w-32 rounded-lg border border-mist px-2 text-xs" aria-label="سبب الرفض" />
                  <button className="h-9 rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-700">رفض</button></form>
              </div>)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
