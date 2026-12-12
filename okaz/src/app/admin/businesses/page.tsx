import Link from "next/link";
import { load } from "@/server/web";
import { adminBusinesses } from "@/server/services/admin";
import { verifyBusinessAction } from "@/app/actions/admin";
import { PageHeader, Badge, Tabs } from "@/components/ui";
import { dateAr } from "@/lib/format";
import { requireStaffPerm, Table, Td } from "../_lib";

const VS: Record<string, [string, string]> = { none: ["غير موثق", "gray"], pending: ["قيد المراجعة", "gold"], verified: ["موثق", "green"], rejected: ["مرفوض", "red"] };
export default async function AdminBusinesses({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaffPerm("businesses.verify");
  const { status } = await searchParams;
  const rows = await load((q) => adminBusinesses(q, status));
  return (
    <>
      <PageHeader title="التجار والشركات" />
      <Tabs active={status ? `/admin/businesses?status=${status}` : "/admin/businesses"} items={[{ href: "/admin/businesses", label: "الكل" }, ...Object.entries(VS).map(([k, [l]]) => ({ href: `/admin/businesses?status=${k}`, label: l }))]} />
      <Table head={["المتجر", "النوع", "المالك", "السجل التجاري", "العروض", "التوثيق", "قرار"]} empty={!rows.length}>
        {rows.map((b) => (
          <tr key={b.id}>
            <Td><Link href={`/stores/${b.slug}`} className="font-semibold text-brand hover:underline">{b.name}</Link><div className="text-xs text-charcoal/50">{dateAr(b.created_at)}</div></Td>
            <Td>{b.kind === "company" ? "شركة" : "تاجر"}</Td><Td>{b.owner_name}</Td><Td dir="ltr">{b.commercial_register_no ?? "—"}</Td><Td>{b.products}</Td>
            <Td><Badge tone={VS[b.verification_status][1]}>{VS[b.verification_status][0]}</Badge></Td>
            <Td>{(
              <form action={verifyBusinessAction} className="flex flex-wrap gap-1">
                <input type="hidden" name="businessId" value={b.id} />
                <input name="note" placeholder="ملاحظة (مطلوبة عند الرفض)" className="h-9 w-40 rounded-lg border border-mist px-2 text-xs" aria-label="ملاحظة" />
                {b.verification_status !== "verified" && <button name="approve" value="1" className="h-9 rounded-lg bg-brand px-2 text-xs font-semibold text-white">توثيق</button>}
                <button name="approve" value="0" className="h-9 rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-700">{b.verification_status === "verified" ? "سحب التوثيق" : "رفض"}</button>
              </form>)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
