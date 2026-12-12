import Link from "next/link";
import { SlidersHorizontal, ChevronRight, ChevronLeft, SearchX } from "lucide-react";
import { load } from "@/server/web";
import { parseFilters, searchProducts, KINDS, CONDITIONS } from "@/server/services/products";
import { listCategories, listCities } from "@/server/services/taxonomy";
import { ProductGrid } from "@/components/ProductCard";
import { Empty, Input, Select, btn, Label, LinkButton } from "@/components/ui";
import { CONDITION_LABEL, KIND_LABEL, num } from "@/lib/format";
import { SaveSearch } from "./SaveSearch";

export const metadata = { title: "استكشف العروض" };

export default async function Explore({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = parseFilters(sp);
  const { res, cats, cities, actor } = await load(async (q, actor) => ({
    res: await searchProducts(q, f), cats: await listCategories(q), cities: await listCities(q), actor,
  }));
  const cat = cats.find((c) => c.slug === f.category);
  const city = cities.find((c) => c.slug === f.city);
  const qs = (patch: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...f, ...patch })) if (v !== undefined && v !== "" && v !== false) u.set(k, String(v));
    return `/explore?${u}`;
  };
  const query = new URLSearchParams(Object.entries(f).filter(([k, v]) => v != null && v !== "" && k !== "page").map(([k, v]) => [k, String(v)])).toString();

  const filters = (
    <form action="/explore" className="space-y-4" aria-label="الفلاتر">
      <div><Label htmlFor="q">كلمة البحث</Label><Input id="q" name="q" defaultValue={f.q} placeholder="مثال: ثلاجة، تصميم شعار" /></div>
      <div><Label htmlFor="category">التصنيف</Label>
        <Select id="category" name="category" defaultValue={f.category ?? ""}><option value="">الكل</option>{cats.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}</Select></div>
      {cat && cat.subcategories.length > 0 && (
        <div><Label htmlFor="sub">التصنيف الفرعي</Label>
          <Select id="sub" name="sub" defaultValue={f.sub ?? ""}><option value="">الكل</option>{cat.subcategories.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}</Select></div>
      )}
      <div><Label htmlFor="city">المدينة</Label>
        <Select id="city" name="city" defaultValue={f.city ?? ""}><option value="">كل المدن</option>{cities.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}</Select></div>
      {city && city.districts.length > 0 && (
        <div><Label htmlFor="district">المنطقة</Label>
          <Select id="district" name="district" defaultValue={f.district ?? ""}><option value="">كل المناطق</option>{city.districts.map((d) => <option key={d.id} value={d.id}>{d.name_ar}</option>)}</Select></div>
      )}
      <div><Label>القيمة التقديرية (د.ل)</Label>
        <div className="grid grid-cols-2 gap-2"><Input name="minValue" type="number" min={0} placeholder="من" defaultValue={f.minValue} aria-label="القيمة من" /><Input name="maxValue" type="number" min={0} placeholder="إلى" defaultValue={f.maxValue} aria-label="القيمة إلى" /></div></div>
      <div><Label htmlFor="kind">نوع العرض</Label>
        <Select id="kind" name="kind" defaultValue={f.kind ?? ""}><option value="">الكل</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</Select></div>
      <div><Label htmlFor="condition">الحالة</Label>
        <Select id="condition" name="condition" defaultValue={f.condition ?? ""}><option value="">الكل</option>{CONDITIONS.filter((c) => c !== "not_applicable").map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}</Select></div>
      <div><Label htmlFor="exchange">نوع التبادل</Label>
        <Select id="exchange" name="exchange" defaultValue={f.exchange ?? ""}><option value="">الكل</option><option value="direct">تبادل مباشر</option><option value="cash">يقبل فرق قيمة</option><option value="multi">دائرة عكاظ (متعدد الأطراف)</option></Select></div>
      <div><Label htmlFor="seller">المعلن</Label>
        <Select id="seller" name="seller" defaultValue={f.seller ?? ""}><option value="">الكل</option><option value="individual">أفراد</option><option value="merchant">تجار</option><option value="business">شركات</option></Select></div>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="featured" value="1" defaultChecked={!!f.featured} className="h-4 w-4 accent-brand" />العروض المميزة فقط</label>
      <input type="hidden" name="sort" value={f.sort ?? "newest"} />
      <div className="flex gap-2"><button className={btn("primary", "md", "flex-1")}>تطبيق الفلاتر</button><Link href="/explore" className={btn("ghost", "md")}>مسح</Link></div>
    </form>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-emerald-deep">{f.q ? `نتائج «${f.q}»` : cat ? cat.name_ar : "استكشف العروض"}</h1>
          <p className="text-sm text-charcoal/60">{num(res.total)} عرض متاح{city ? ` في ${city.name_ar}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actor && query && <SaveSearch query={query} />}
          <nav className="flex gap-1 rounded-xl bg-white p-1 text-sm shadow-card" aria-label="الترتيب">
            {[["newest", "الأحدث"], ["value_asc", "الأقل قيمة"], ["value_desc", "الأعلى قيمة"]].map(([k, l]) => (
              <Link key={k} href={qs({ sort: k, page: undefined })} aria-current={(f.sort ?? "newest") === k ? "true" : undefined}
                className={`rounded-lg px-3 py-1.5 font-semibold ${(f.sort ?? "newest") === k ? "bg-brand text-white" : "text-charcoal/65 hover:bg-mist"}`}>{l}</Link>
            ))}
          </nav>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[270px_1fr]">
        <aside>
          <details className="rounded-2xl bg-white p-4 shadow-card lg:hidden">
            <summary className="flex cursor-pointer items-center gap-2 font-bold"><SlidersHorizontal className="h-4 w-4" />الفلاتر</summary>
            <div className="mt-4">{filters}</div>
          </details>
          <div className="sticky top-32 hidden rounded-2xl bg-white p-5 shadow-card lg:block">{filters}</div>
        </aside>
        <section aria-live="polite">
          {res.items.length ? (
            <>
              <ProductGrid items={res.items} signedIn={!!actor} />
              {res.pages > 1 && (
                <nav className="mt-8 flex items-center justify-center gap-2" aria-label="الصفحات">
                  {res.page > 1 && <Link href={qs({ page: res.page - 1 })} className={btn("outline", "sm")}><ChevronRight className="h-4 w-4" />السابق</Link>}
                  <span className="text-sm text-charcoal/60">صفحة {res.page} من {res.pages}</span>
                  {res.page < res.pages && <Link href={qs({ page: res.page + 1 })} className={btn("outline", "sm")}>التالي<ChevronLeft className="h-4 w-4" /></Link>}
                </nav>
              )}
            </>
          ) : (
            <Empty icon={<SearchX className="h-7 w-7" />} title="لا توجد نتائج مطابقة" body="جرّب كلمات أخرى أو خفّف الفلاتر. يمكنك حفظ البحث لنبلغك فور ظهور عرض مطابق."
              action={<div className="flex gap-2">{actor && query && <SaveSearch query={query} />}<LinkButton href="/explore" variant="outline">عرض كل العروض</LinkButton></div>} />
          )}
        </section>
      </div>
    </div>
  );
}
