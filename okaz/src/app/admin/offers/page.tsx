import Link from "next/link";
import { load } from "@/server/web";
import { adminOffers } from "@/server/services/admin";
import { PageHeader, StatusBadge, Tabs } from "@/components/ui";
import { OFFER_STATUS, dateAr, lyd } from "@/lib/format";
import { requireStaffPerm, Table, Td } from "../_lib";

export default async function AdminOffers({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaffPerm("offers.view");
  const { status } = await searchParams;
  const rows = await load((q) => adminOffers(q, status));
  return (
    <>
      <PageHeader title="عروض التبادل" subtitle="متابعة فقط — قرارات القبول والرفض لأطراف العرض" />
      <Tabs active={status ? `/admin/offers?status=${status}` : "/admin/offers"} items={[{ href: "/admin/offers", label: "الكل" }, ...Object.entries(OFFER_STATUS).map(([k, [l]]) => ({ href: `/admin/offers?status=${k}`, label: l }))]} />
      <Table head={["العرض على", "من", "إلى", "فرق نقدي", "الحالة", "التاريخ"]} empty={!rows.length}>
        {rows.map((o) => (
          <tr key={o.id}><Td><Link href={`/offers/${o.id}`} className="font-semibold text-brand hover:underline">{o.product_title}</Link></Td><Td>{o.from_name}</Td><Td>{o.to_name}</Td>
            <Td>{Number(o.cash_difference) ? lyd(o.cash_difference) : "—"}</Td><Td><StatusBadge map={OFFER_STATUS} status={o.status} /></Td><Td>{dateAr(o.created_at, true)}</Td></tr>
        ))}
      </Table>
    </>
  );
}
