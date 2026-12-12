import Link from "next/link";
import { load } from "@/server/web";
import { listReports } from "@/server/services/admin";
import { REPORT_REASONS } from "@/server/services/reports";
import { handleReportAction } from "@/app/actions/admin";
import { PageHeader, Badge, Tabs } from "@/components/ui";
import { timeAgo } from "@/lib/format";
import { requireStaffPerm, Table, Td } from "../_lib";

const RS: Record<string, [string, string]> = { open: ["مفتوح", "red"], reviewing: ["قيد المراجعة", "gold"], resolved: ["تم الحل", "green"], dismissed: ["مرفوض", "gray"] };
const TT: Record<string, string> = { product: "عرض", user: "مستخدم", message: "رسالة", conversation: "محادثة", business: "متجر", review: "تقييم" };
const link = (t: string, id: string) => ({ product: `/products/${id}`, user: `/users/${id}`, business: `/admin/businesses` } as Record<string, string>)[t];

export default async function AdminReports({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaffPerm("reports.manage");
  const { status } = await searchParams;
  const rows = await load((q) => listReports(q, status));
  return (
    <>
      <PageHeader title="البلاغات" subtitle="المحادثات الخاصة لا تظهر للإدارة إلا عند وجود بلاغ مفتوح عليها" />
      <Tabs active={status ? `/admin/reports?status=${status}` : "/admin/reports"} items={[{ href: "/admin/reports", label: "الكل" }, ...Object.entries(RS).map(([k, [l]]) => ({ href: `/admin/reports?status=${k}`, label: l }))]} />
      <Table head={["البلاغ", "العنصر", "المُبلّغ", "الحالة", "إجراء"]} empty={!rows.length}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td><p className="font-semibold">{REPORT_REASONS[r.reason as keyof typeof REPORT_REASONS] ?? r.reason}</p>{r.details && <p className="mt-1 max-w-xs text-xs text-charcoal/70">{r.details}</p>}<p className="text-xs text-charcoal/50">{timeAgo(r.created_at)}</p></Td>
            <Td><Badge>{TT[r.target_type]}</Badge> {link(r.target_type, r.target_id) ? <Link href={link(r.target_type, r.target_id)!} className="text-brand hover:underline">{r.target_label ?? "عرض"}</Link> : <span className="text-xs">{r.target_label}</span>}
              {r.conversation_id && ["open", "reviewing"].includes(r.status) && <Link href={`/admin/reports/conversation/${r.conversation_id}`} className="mt-1 block text-xs font-semibold text-brand underline">فتح المحادثة المُبلّغ عنها</Link>}</Td>
            <Td><Link href={`/users/${r.reporter_id}`} className="hover:underline">{r.reporter_name}</Link></Td>
            <Td><Badge tone={RS[r.status][1]}>{RS[r.status][0]}</Badge>{r.resolution_note && <p className="mt-1 text-xs text-charcoal/60">{r.resolution_note}</p>}</Td>
            <Td>{["open", "reviewing"].includes(r.status) && (
              <form action={handleReportAction} className="flex flex-wrap gap-1">
                <input type="hidden" name="reportId" value={r.id} />
                <input name="note" placeholder="ملاحظة القرار" className="h-9 w-32 rounded-lg border border-mist px-2 text-xs" aria-label="ملاحظة" />
                {r.status === "open" && <button name="status" value="reviewing" className="h-9 rounded-lg bg-gold/20 px-2 text-xs font-semibold text-gold-dark">مراجعة</button>}
                <button name="status" value="resolved" className="h-9 rounded-lg bg-brand px-2 text-xs font-semibold text-white">تم الحل</button>
                <button name="status" value="dismissed" className="h-9 rounded-lg bg-mist px-2 text-xs font-semibold">رفض</button>
              </form>)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
