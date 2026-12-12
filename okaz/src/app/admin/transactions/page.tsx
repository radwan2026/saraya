import Link from "next/link";
import { load } from "@/server/web";
import { adminTransactions } from "@/server/services/admin";
import { PageHeader, StatusBadge, Tabs, Badge } from "@/components/ui";
import { TX_STATUS, dateAr } from "@/lib/format";
import { requireStaffPerm, Table, Td } from "../_lib";

export default async function AdminTx({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaffPerm("transactions.manage");
  const { status } = await searchParams;
  const rows = await load((q) => adminTransactions(q, status));
  return (
    <>
      <PageHeader title="العمليات والنزاعات" />
      <Tabs active={status ? `/admin/transactions?status=${status}` : "/admin/transactions"} items={[{ href: "/admin/transactions", label: "الكل" }, ...["disputed", "accepted", "scheduled", "inspection", "completed", "cancelled"].map((k) => ({ href: `/admin/transactions?status=${k}`, label: TX_STATUS[k][0] }))]} />
      <Table head={["الرقم", "الأطراف", "النوع", "الحالة", "سبب النزاع", "آخر تحديث"]} empty={!rows.length}>
        {rows.map((t) => (
          <tr key={t.id}><Td><Link href={`/admin/transactions/${t.id}`} className="font-mono font-semibold text-brand hover:underline" dir="ltr">{t.code}</Link></Td><Td>{t.parties.join("، ")}</Td>
            <Td>{t.is_circle ? <Badge tone="gold">دائرة عكاظ</Badge> : "مباشر"}</Td><Td><StatusBadge map={TX_STATUS} status={t.status} /></Td><Td className="max-w-xs text-xs">{t.dispute_reason ?? "—"}</Td><Td>{dateAr(t.created_at)}</Td></tr>
        ))}
      </Table>
    </>
  );
}
