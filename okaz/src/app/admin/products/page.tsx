import Link from "next/link";
import { load } from "@/server/web";
import { adminProducts } from "@/server/services/admin";
import { moderateProductAction } from "@/app/actions/admin";
import { PageHeader, Badge, Input, Select, StatusBadge } from "@/components/ui";
import { PRODUCT_STATUS, dateAr, lyd } from "@/lib/format";
import { requireStaffPerm, Table, Td, Filters, Pager, qs } from "../_lib";

export default async function AdminProducts({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await requireStaffPerm("products.moderate");
  const sp = await searchParams; const page = Number(sp.page) || 1;
  const rows = await load((q) => adminProducts(q, { ...sp, page }));
  return (
    <>
      <PageHeader title="المنتجات والخدمات" subtitle="مراجعة المحتوى والصور والعروض المُبلّغ عنها" />
      <Filters>
        <Input name="q" defaultValue={sp.q} placeholder="عنوان العرض" className="max-w-xs" aria-label="بحث" />
        <Select name="status" defaultValue={sp.status ?? ""} className="max-w-[12rem]" aria-label="الحالة"><option value="">كل الحالات</option>{Object.entries(PRODUCT_STATUS).filter(([k]) => k !== "draft").map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select>
      </Filters>
      <Table head={["العرض", "المالك", "التصنيف", "القيمة التقديرية", "الحالة", "بلاغات", "إجراء"]} empty={!rows.length}>
        {rows.map((p) => (
          <tr key={p.id}>
            <Td><div className="flex items-center gap-2">{/* eslint-disable-next-line @next/next/no-img-element */}{p.image_url ? <img src={p.image_url} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="h-12 w-12 rounded-lg bg-mist" />}
              <div><Link href={`/products/${p.id}`} className="font-semibold text-brand hover:underline">{p.title}</Link><div className="text-xs text-charcoal/50">{dateAr(p.created_at)} {p.is_demo && <Badge tone="gold">تجريبي</Badge>}</div></div></div></Td>
            <Td><Link href={`/users/${p.owner_id}`} className="hover:underline">{p.owner_name}</Link></Td><Td>{p.category}</Td><Td>{lyd(p.estimated_value)}</Td>
            <Td><StatusBadge map={PRODUCT_STATUS} status={p.status} /></Td>
            <Td>{p.reports ? <Link href="/admin/reports"><Badge tone="red">{p.reports}</Badge></Link> : "—"}</Td>
            <Td>
              <form action={moderateProductAction} className="flex flex-wrap gap-1">
                <input type="hidden" name="productId" value={p.id} />
                <input name="note" placeholder="سبب (يظهر للمالك)" className="h-9 w-32 rounded-lg border border-mist px-2 text-xs" aria-label="سبب" />
                {p.status === "pending_review" && <button name="action" value="approve" className="h-9 rounded-lg bg-brand px-2 text-xs font-semibold text-white">اعتماد</button>}
                {p.status === "hidden" && <button name="action" value="restore" className="h-9 rounded-lg bg-brand-50 px-2 text-xs font-semibold text-brand">استعادة</button>}
                {["active", "pending_review", "paused"].includes(p.status) && <button name="action" value="hide" className="h-9 rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-700">إخفاء</button>}
              </form>
            </Td>
          </tr>
        ))}
      </Table>
      <Pager page={page} total={rows[0]?.total ?? 0} base={`/admin/products${qs({ q: sp.q, status: sp.status })}`} />
    </>
  );
}
