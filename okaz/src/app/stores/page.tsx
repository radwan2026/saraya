import Link from "next/link";
import { BadgeCheck, Store, MapPin } from "lucide-react";
import { load } from "@/server/web";
import { listStores } from "@/server/services/stores";
import { listCities } from "@/server/services/taxonomy";
import { Badge, Empty, Input, Select, Stars, PageHeader, btn, LinkButton } from "@/components/ui";
export const metadata = { title: "المتاجر" };
export default async function Stores({ searchParams }: { searchParams: Promise<{ q?: string; city?: string }> }) {
  const sp = await searchParams;
  const d = await load(async (q, actor) => ({ stores: await listStores(q, { q: sp.q, city: sp.city }), cities: await listCities(q), actor }));
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <PageHeader title="متاجر عكاظ" subtitle="تجار وشركات يقبلون التبادل" actions={<LinkButton href={d.actor ? "/dashboard/store" : "/register"} variant="gold">أنشئ متجرك</LinkButton>} />
      <form className="mb-6 flex flex-wrap gap-2" role="search"><Input name="q" defaultValue={sp.q} placeholder="ابحث باسم المتجر" className="max-w-xs" aria-label="بحث" />
        <Select name="city" defaultValue={sp.city ?? ""} className="max-w-[12rem]" aria-label="المدينة"><option value="">كل المدن</option>{d.cities.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}</Select><button className={btn()}>بحث</button></form>
      {d.stores.length === 0 ? <Empty title="لا توجد متاجر مطابقة" /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {d.stores.map((s) => (
            <Link key={s.id} href={`/stores/${s.slug}`} className="overflow-hidden rounded-2xl bg-white shadow-card hover:shadow-lift">
              <div className="h-24 bg-gradient-to-l from-brand to-emerald-deep pattern-okaz">{s.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.cover_url} alt="" className="h-24 w-full object-cover" />}</div>
              <div className="p-4 pt-0">
                <span className="-mt-7 grid h-14 w-14 place-items-center overflow-hidden rounded-2xl bg-white text-brand shadow ring-4 ring-white">{s.logo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.logo_url} alt="" className="h-full w-full object-cover" /> : <Store className="h-6 w-6" />}</span>
                <p className="mt-2 flex items-center gap-1.5 font-bold">{s.name}{s.verification_status === "verified" && <BadgeCheck className="h-4 w-4 text-brand" aria-label="موثق" />}</p>
                <p className="flex items-center gap-1 text-xs text-charcoal/60"><MapPin className="h-3.5 w-3.5" />{s.city_name ?? "ليبيا"} · {s.product_count} عرض</p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5"><Stars value={Number(s.avg_rating)} size="h-3.5 w-3.5" />{s.is_demo && <Badge tone="gold">تجريبي</Badge>}{s.kind === "company" && <Badge tone="blue">B2B</Badge>}</div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
