import Link from "next/link";
import { requireUser, load } from "@/server/web";
import { listOffers } from "@/server/services/offers";
import { Empty, PageHeader, StatusBadge, Tabs, LinkButton } from "@/components/ui";
import { OFFER_STATUS, timeAgo, lyd } from "@/lib/format";

export const metadata = { title: "عروض التبادل" };

export default async function Offers({ searchParams }: { searchParams: Promise<{ box?: string }> }) {
  const actor = await requireUser();
  const box = (["received", "sent", "negotiating"].includes((await searchParams).box ?? "") ? (await searchParams).box : "received") as "received";
  const items = await load((q) => listOffers(q, actor, box));
  const pending = items.filter((o) => o.status === "pending").length;
  return (
    <>
      <PageHeader title="عروض التبادل" />
      <Tabs active={`/dashboard/offers?box=${box}`} items={[
        { href: "/dashboard/offers?box=received", label: "المستلمة", count: box === "received" ? pending : undefined },
        { href: "/dashboard/offers?box=sent", label: "المرسلة" }, { href: "/dashboard/offers?box=negotiating", label: "قيد التفاوض" }]} />
      {items.length === 0 ? <Empty title="لا توجد عروض" body={box === "received" ? "عندما يقدم أحدهم عرضاً على عروضك سيظهر هنا." : "تصفح السوق وقدّم عرض تبادل على ما يعجبك."} action={<LinkButton href="/explore">تصفح السوق</LinkButton>} /> : (
        <ul className="space-y-2">
          {items.map((o) => (
            <li key={o.id}><Link href={`/offers/${o.id}`} className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-card hover:shadow-lift">
              {o.image_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={o.image_url} alt="" className="h-14 w-14 rounded-xl object-cover" /> : <span className="h-14 w-14 rounded-xl bg-mist" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{o.product_title}{o.parent_offer_id && <span className="ms-2 text-xs text-sky-700">عرض مضاد</span>}</p>
                <p className="text-xs text-charcoal/60">{o.from_user_id === actor.id ? `إلى ${o.to_name}` : `من ${o.from_name}`} · {o.offered_count} عنصر مقدم{Number(o.cash_difference) > 0 && ` + ${lyd(o.cash_difference)}`} · {timeAgo(o.created_at)}</p>
              </div>
              <StatusBadge map={OFFER_STATUS} status={o.status} />
            </Link></li>
          ))}
        </ul>
      )}
    </>
  );
}
