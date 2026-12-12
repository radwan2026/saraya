import Link from "next/link";
import { Users } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { listTransactions } from "@/server/services/transactions";
import { Empty, PageHeader, StatusBadge, Tabs } from "@/components/ui";
import { TX_STATUS, dateAr } from "@/lib/format";

export const metadata = { title: "عمليات التبادل" };
export default async function Txs({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const actor = await requireUser();
  const f = (await searchParams).f === "completed" ? "completed" : "active";
  const items = await load((q) => listTransactions(q, actor, f));
  return (
    <>
      <PageHeader title="عمليات التبادل" />
      <Tabs active={`/dashboard/transactions?f=${f}`} items={[{ href: "/dashboard/transactions?f=active", label: "الجارية" }, { href: "/dashboard/transactions?f=completed", label: "المكتملة والمنتهية" }]} />
      {items.length === 0 ? <Empty title="لا توجد عمليات" body="تُنشأ العملية تلقائياً عند قبول عرض تبادل أو اعتماد دائرة عكاظ." /> : (
        <ul className="space-y-2">{items.map((t) => (
          <li key={t.id}><Link href={`/transactions/${t.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-card hover:shadow-lift">
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{t.is_circle && <Users className="me-1 inline h-4 w-4 text-brand" />}{t.titles.join(" ⇄ ")}</p>
              <p className="text-xs text-charcoal/60"><span dir="ltr">{t.code}</span> · مع {t.others.join("، ")} · {t.meeting_at ? `التسليم ${dateAr(t.meeting_at, true)}` : dateAr(t.created_at)}</p>
            </div><StatusBadge map={TX_STATUS} status={t.status} /></Link></li>))}</ul>
      )}
    </>
  );
}
