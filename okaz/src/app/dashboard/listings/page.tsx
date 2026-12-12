import Link from "next/link";
import { Plus, Pencil, Eye, Trash2 } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { listOwnerProducts } from "@/server/services/products";
import { Empty, LinkButton, PageHeader, StatusBadge, Tabs, btn } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { deleteProductAction, productStatusAction } from "@/app/actions/products";
import { KIND_LABEL, PRODUCT_STATUS, lyd, timeAgo } from "@/lib/format";

export const metadata = { title: "عروضي" };
const TABS: Record<string, { label: string; statuses?: string[]; kinds?: string[] }> = {
  all: { label: "الكل" }, products: { label: "منتجاتي", kinds: ["product", "equipment", "stock"] }, services: { label: "خدماتي ومهاراتي", kinds: ["service", "skill"] },
  draft: { label: "المسودات", statuses: ["draft"] }, archived: { label: "المؤرشفة", statuses: ["archived", "exchanged", "hidden"] },
};

export default async function Listings({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const actor = await requireUser();
  const tab = (await searchParams).tab ?? "all";
  const t = TABS[tab] ?? TABS.all;
  const all = await load((q) => listOwnerProducts(q, actor.id, t.statuses));
  const items = all.filter((p) => !t.kinds || t.kinds.includes(p.kind));
  return (
    <>
      <PageHeader title="عروضي وخدماتي" actions={<LinkButton href="/products/new" variant="gold"><Plus className="h-4 w-4" />عرض جديد</LinkButton>} />
      <Tabs active={`/dashboard/listings?tab=${tab}`} items={Object.entries(TABS).map(([k, v]) => ({ href: `/dashboard/listings?tab=${k}`, label: v.label }))} />
      {items.length === 0 ? <Empty title="لا توجد عروض هنا" body="أضف منتجاً أو خدمة أو مهارة لتبدأ التبادل." action={<LinkButton href="/products/new">أضف عرضاً</LinkButton>} /> : (
        <ul className="space-y-3">
          {items.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 shadow-card">
              {p.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.image_url} alt="" className="h-16 w-20 rounded-xl object-cover" /> : <span className="grid h-16 w-20 place-items-center rounded-xl bg-mist text-xs">{KIND_LABEL[p.kind]}</span>}
              <div className="min-w-0 flex-1">
                <Link href={p.status === "draft" ? `/products/${p.id}/edit?step=${p.draft_step}` : `/products/${p.id}`} className="block truncate font-bold hover:text-brand">{p.title}</Link>
                <p className="flex flex-wrap items-center gap-2 text-xs text-charcoal/60"><StatusBadge map={PRODUCT_STATUS} status={p.status} />{KIND_LABEL[p.kind]} · {lyd(p.estimated_value)} · {timeAgo(p.created_at)}
                  {p.offer_count > 0 && <Link href="/dashboard/offers?box=received" className="font-bold text-gold-dark">{p.offer_count} عرض معلق</Link>}</p>
              </div>
              <div className="flex gap-1">
                {p.status === "draft" ? <Link href={`/products/${p.id}/edit?step=${p.draft_step}`} className={btn("primary", "sm")}>أكمل المسودة</Link> : <>
                  <Link href={`/products/${p.id}`} className={btn("ghost", "sm")} aria-label="عرض"><Eye className="h-4 w-4" /></Link>
                  <Link href={`/products/${p.id}/edit?step=1`} className={btn("ghost", "sm")} aria-label="تعديل"><Pencil className="h-4 w-4" /></Link></>}
                {p.status === "active" && <form action={productStatusAction}><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="to" value="archived" /><ConfirmSubmit variant="ghost" size="sm" title="أرشفة العرض؟" confirmText="أرشفة">أرشفة</ConfirmSubmit></form>}
                {p.status !== "reserved" && <form action={deleteProductAction}><input type="hidden" name="productId" value={p.id} />
                  <ConfirmSubmit variant="ghost" size="sm" danger title="حذف العرض نهائياً؟" body="سيُزال من السوق وتُغلق العروض المعلقة عليه." confirmText="حذف"><Trash2 className="h-4 w-4 text-red-600" /><span className="sr-only">حذف</span></ConfirmSubmit></form>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
