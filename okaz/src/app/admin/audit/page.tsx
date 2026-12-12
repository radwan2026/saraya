import { load } from "@/server/web";
import { listAudit } from "@/server/services/admin";
import { PageHeader, Input } from "@/components/ui";
import { dateAr } from "@/lib/format";
import { requireStaffPerm, Table, Td, Filters, Pager, qs } from "../_lib";

export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireStaffPerm("audit.view");
  const sp = await searchParams; const page = Number(sp.page) || 1;
  const rows = await load((q) => listAudit(q, { q: sp.q, page }));
  return (
    <>
      <PageHeader title="سجل التدقيق" subtitle="سجل غير قابل للتعديل أو الحذف من التطبيق (مفروض على مستوى قاعدة البيانات)" />
      <Filters><Input name="q" defaultValue={sp.q} placeholder="الإجراء أو معرف العنصر" className="max-w-xs" dir="ltr" aria-label="بحث" /></Filters>
      <Table head={["الوقت", "المنفذ", "الإجراء", "العنصر", "تفاصيل"]} empty={!rows.length}>
        {rows.map((r) => (
          <tr key={r.id}><Td className="whitespace-nowrap text-xs">{dateAr(r.created_at, true)}</Td><Td>{r.actor_name ?? "النظام"}</Td><Td><code className="text-xs" dir="ltr">{r.action}</code></Td>
            <Td className="text-xs" dir="ltr">{r.target_type}{r.target_id && `:${r.target_id.slice(0, 8)}`}</Td>
            <Td><code className="block max-w-sm truncate text-[0.7rem] text-charcoal/60" dir="ltr" title={JSON.stringify(r.data)}>{r.data ? JSON.stringify(r.data) : ""}</code></Td></tr>
        ))}
      </Table>
      <Pager page={page} total={rows[0]?.total ?? 0} base={`/admin/audit${qs({ q: sp.q })}`} />
    </>
  );
}
