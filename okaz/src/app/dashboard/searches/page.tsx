import Link from "next/link";
import { Bell, BellOff, Trash2 } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { listSavedSearches } from "@/server/services/products";
import { Empty, PageHeader, LinkButton, btn } from "@/components/ui";
import { deleteSavedSearchAction, toggleSearchNotifyAction } from "@/app/actions/products";
import { timeAgo } from "@/lib/format";
export const metadata = { title: "عمليات البحث المحفوظة" };
export default async function Searches() {
  const actor = await requireUser();
  const items = await load((q) => listSavedSearches(q, actor));
  return (
    <>
      <PageHeader title="عمليات البحث المحفوظة" subtitle="نرسل لك إشعاراً عند نشر عرض جديد يطابق بحثك" />
      {items.length === 0 ? <Empty title="لا توجد عمليات بحث محفوظة" body="ابحث في السوق ثم اضغط «احفظ البحث ونبّهني»." action={<LinkButton href="/explore">ابدأ البحث</LinkButton>} /> : (
        <ul className="space-y-2">{items.map((s) => {
          const qs = new URLSearchParams(Object.entries(s.query).map(([k, v]) => [k, String(v)])).toString();
          return (
            <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card">
              <div className="min-w-0 flex-1"><Link href={`/explore?${qs}`} className="font-bold hover:text-brand">{s.name}</Link>
                <p className="truncate text-xs text-charcoal/55" dir="ltr">{decodeURIComponent(qs)}</p><p className="text-xs text-charcoal/50">{timeAgo(s.created_at)}</p></div>
              <form action={toggleSearchNotifyAction}><input type="hidden" name="id" value={s.id} /><button className={btn("ghost", "sm")} aria-label={s.notify ? "إيقاف التنبيه" : "تفعيل التنبيه"}>{s.notify ? <Bell className="h-4 w-4 text-brand" /> : <BellOff className="h-4 w-4" />}</button></form>
              <form action={deleteSavedSearchAction}><input type="hidden" name="id" value={s.id} /><button className={btn("ghost", "sm")} aria-label="حذف"><Trash2 className="h-4 w-4 text-red-600" /></button></form>
            </li>);
        })}</ul>
      )}
    </>
  );
}
