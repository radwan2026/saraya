import Link from "next/link";
import { ChevronRight, ChevronLeft, SearchX, Filter, Search, ArrowLeft, LayoutGrid, ChevronDown } from "lucide-react";
import { load } from "@/server/web";
import { parseFilters, searchProducts, KINDS, CONDITIONS } from "@/server/services/products";
import { listCategories, listCities } from "@/server/services/taxonomy";
import { ProductGrid } from "@/components/ProductCard";
import { CategoryIcon } from "@/components/CategoryIcon";
import { Empty, btn, LinkButton } from "@/components/ui";
import { CONDITION_LABEL, KIND_LABEL, num } from "@/lib/format";
import { SaveSearch } from "./SaveSearch";
import { SortSelect } from "./SortSelect";

export const metadata = { title: "اكتشف العروض" };

const field = "h-11 w-full appearance-none rounded-xl border border-mist bg-white pe-9 ps-3 text-sm font-semibold text-charcoal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20";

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
  const hasFilters = !!query.replace(/(^|&)sort=[^&]*/, "");

  const filters = (p: string) => (
    <form action="/explore" aria-label="تصفية النتائج" className="divide-y divide-mist">
      <div className="pb-3 pt-4">
        <label htmlFor={`${p}-q`} className="mb-2 block font-bold text-charcoal">كلمة البحث</label>
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal/45" aria-hidden />
          <input id={`${p}-q`} name="q" defaultValue={f.q} placeholder="ابحث عن منتج أو خدمة…" className="h-11 w-full rounded-xl border border-mist bg-white pe-3 ps-9 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
        </div>
      </div>
      <input type="hidden" name="sort" value={f.sort ?? "newest"} />

      <Group title="التصنيفات">
        <ul className="space-y-0.5">
          <li><CatLink href={qs({ category: undefined, sub: undefined, page: undefined })} active={!cat}><LayoutGrid className="h-4 w-4" />الكل</CatLink></li>
          {cats.map((c) => (
            <li key={c.id}><CatLink href={qs({ category: c.slug, sub: undefined, page: undefined })} active={cat?.id === c.id}><CategoryIcon name={c.icon} className="h-4 w-4" />{c.name_ar}</CatLink></li>
          ))}
        </ul>
        {cat && <input type="hidden" name="category" value={cat.slug} />}
        {cat && cat.subcategories.length > 0 && (
          <Sel id={`${p}-sub`} name="sub" label="التصنيف الفرعي" defaultValue={f.sub ?? ""} className="mt-3">
            <option value="">كل {cat.name_ar}</option>{cat.subcategories.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
          </Sel>
        )}
      </Group>

      <Group title="المدينة">
        <Sel id={`${p}-city`} name="city" label="المدينة" defaultValue={f.city ?? ""}>
          <option value="">كل المدن</option>{cities.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}
        </Sel>
      </Group>
      <Group title="المنطقة">
        <Sel id={`${p}-district`} name="district" label="المنطقة" defaultValue={f.district ?? ""} disabled={!city}>
          <option value="">{city ? "جميع المناطق" : "اختر المدينة أولاً"}</option>{city?.districts.map((d) => <option key={d.id} value={d.id}>{d.name_ar}</option>)}
        </Sel>
      </Group>

      <Group title="حالة المنتج">
        <div className="space-y-2">
          <Radio name="condition" value="" checked={!f.condition}>الكل</Radio>
          {CONDITIONS.filter((c) => c !== "not_applicable").map((c) => <Radio key={c} name="condition" value={c} checked={f.condition === c}>{CONDITION_LABEL[c]}</Radio>)}
        </div>
      </Group>

      <Group title="نوع التبادل">
        <Sel id={`${p}-exchange`} name="exchange" label="نوع التبادل" defaultValue={f.exchange ?? ""}>
          <option value="">كل الأنواع</option><option value="direct">تبادل مباشر</option><option value="cash">يقبل فرق قيمة</option><option value="multi">دائرة عكاظ (متعدد الأطراف)</option>
        </Sel>
      </Group>
      <Group title="نوع العرض">
        <Sel id={`${p}-kind`} name="kind" label="نوع العرض" defaultValue={f.kind ?? ""}>
          <option value="">الكل</option>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </Sel>
        <Sel id={`${p}-seller`} name="seller" label="المعلن" defaultValue={f.seller ?? ""} className="mt-2">
          <option value="">كل المعلنين</option><option value="individual">أفراد</option><option value="merchant">تجار</option><option value="business">شركات</option>
        </Sel>
      </Group>

      <Group title="القيمة التقديرية">
        <div className="grid grid-cols-2 gap-2">
          <Money name="minValue" label="من" value={f.minValue} />
          <Money name="maxValue" label="إلى" value={f.maxValue} />
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="featured" value="1" defaultChecked={!!f.featured} className="h-4 w-4 accent-brand" />العروض المميزة فقط</label>
      </Group>

      <div className="flex gap-2 pt-4">
        <button className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-brand to-emerald-deep font-bold text-white shadow-card hover:brightness-110"><Search className="h-5 w-5" />بحث</button>
        {hasFilters && <Link href="/explore" className={btn("ghost", "md", "!h-12 !rounded-full")}>مسح</Link>}
      </div>
    </form>
  );

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        {/* Main column comes first in source for mobile; on desktop it sits left of the sidebar (RTL). */}
        <div className="min-w-0 lg:order-2 lg:col-start-1 lg:row-start-1">
          {/* Banner */}
          <section className="relative overflow-hidden rounded-3xl bg-ivory shadow-card ring-1 ring-gold/25">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/banner-explore.webp" alt="" aria-hidden width={1100} height={369}
              className="h-40 w-full object-cover object-left sm:absolute sm:inset-y-0 sm:left-0 sm:h-full sm:w-[64%]" />
            <div aria-hidden className="absolute inset-0 hidden bg-gradient-to-l from-ivory from-[36%] via-ivory/80 via-[48%] to-transparent to-[70%] sm:block" />
            <svg aria-hidden viewBox="0 0 400 200" preserveAspectRatio="none" className="pointer-events-none absolute -top-2 end-0 hidden h-[120%] w-[40%] sm:block">
              <path d="M400 0 C 330 60 300 150 330 210" fill="none" stroke="#08764F" strokeWidth="26" opacity=".9" />
              <path d="M372 0 C 300 70 280 150 306 210" fill="none" stroke="#D9B36C" strokeWidth="5" />
            </svg>
            <div className="relative p-5 sm:max-w-[52%] sm:py-8 sm:ps-8 md:py-10">
              <h1 className="text-2xl font-bold leading-snug text-emerald-deep md:text-4xl">
                {f.q ? <>نتائج «{f.q}»</> : cat ? cat.name_ar : <>بدّل ما لديك…<br /><span className="text-brand">واحصل على ما تحتاجه</span></>}
              </h1>
              <p className="mt-2 text-sm text-charcoal/70 md:text-base"><strong className="text-emerald-deep">عكاظ</strong> تجمعك بمن يبحث عن ما تملكه · {num(res.total)} عرض متاح{city ? ` في ${city.name_ar}` : ""}</p>
              <Link href="/how-it-works" className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-gradient-to-b from-gold-light to-gold px-5 text-sm font-bold text-emerald-deep shadow-card">اعرف المزيد<ArrowLeft className="h-4 w-4" /></Link>
            </div>
          </section>

          {/* Chips + sort */}
          <div className="mt-4 flex flex-col-reverse gap-3 md:flex-row md:items-center">
            <nav aria-label="التصنيفات" className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 [scrollbar-width:none]">
              <Chip href={qs({ category: undefined, sub: undefined, page: undefined })} active={!cat}><LayoutGrid className="h-4 w-4" />الكل</Chip>
              {cats.map((c) => <Chip key={c.id} href={qs({ category: c.slug, sub: undefined, page: undefined })} active={cat?.id === c.id}><CategoryIcon name={c.icon} className="h-4 w-4" />{c.name_ar}</Chip>)}
            </nav>
            <div className="flex shrink-0 items-center gap-2">
              {actor && query && <SaveSearch query={query} />}
              <SortSelect value={f.sort ?? "newest"} hrefs={{ newest: qs({ sort: "newest", page: undefined }), featured: qs({ sort: "featured", page: undefined }), value_asc: qs({ sort: "value_asc", page: undefined }), value_desc: qs({ sort: "value_desc", page: undefined }) }} />
            </div>
          </div>

          {/* Mobile filters */}
          <details className="mt-3 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-mist lg:hidden">
            <summary className="flex cursor-pointer items-center gap-2 bg-emerald-deep px-4 py-3 font-bold text-white"><Filter className="h-4 w-4 text-gold" />تصفية النتائج</summary>
            <div className="px-4 pb-4">{filters("m")}</div>
          </details>

          <section aria-live="polite" className="mt-4">
            {res.items.length ? (
              <>
                <ProductGrid items={res.items} signedIn={!!actor} />
                {res.pages > 1 && (
                  <nav className="mt-8 flex items-center justify-center gap-2" aria-label="الصفحات">
                    {res.page > 1 && <Link href={qs({ page: res.page - 1 })} className={btn("outline", "sm", "!rounded-full")}><ChevronRight className="h-4 w-4" />السابق</Link>}
                    <span className="text-sm text-charcoal/60">صفحة {res.page} من {res.pages}</span>
                    {res.page < res.pages && <Link href={qs({ page: res.page + 1 })} className={btn("outline", "sm", "!rounded-full")}>التالي<ChevronLeft className="h-4 w-4" /></Link>}
                  </nav>
                )}
              </>
            ) : (
              <Empty icon={<SearchX className="h-7 w-7" />} title="لا توجد نتائج مطابقة" body="جرّب كلمات أخرى أو خفّف الفلاتر. يمكنك حفظ البحث لنبلغك فور ظهور عرض مطابق."
                action={<div className="flex gap-2">{actor && query && <SaveSearch query={query} />}<LinkButton href="/explore" variant="outline">عرض كل العروض</LinkButton></div>} />
            )}
          </section>
        </div>

        {/* Desktop sidebar */}
        <aside className="hidden lg:order-1 lg:col-start-2 lg:row-start-1 lg:block">
          <div className="sticky top-24 overflow-hidden rounded-2xl bg-white shadow-card ring-1 ring-mist">
            <h2 className="flex items-center gap-2 bg-gradient-to-l from-emerald-deep to-brand px-5 py-3.5 font-bold text-white"><Filter className="h-5 w-5 text-gold" />تصفية النتائج</h2>
            <div className="px-5 pb-5">{filters("d")}</div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details open className="group py-3">
      <summary className="mb-2 flex cursor-pointer list-none items-center justify-between font-bold text-charcoal [&::-webkit-details-marker]:hidden">
        {title}<ChevronDown className="h-4 w-4 text-charcoal/50 transition group-open:rotate-180" aria-hidden />
      </summary>
      {children}
    </details>
  );
}

function CatLink({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "true" : undefined}
      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${active ? "bg-brand-50 text-emerald-deep" : "text-charcoal/75 hover:bg-ivory hover:text-brand"}`}>
      <span className={`flex items-center gap-2.5 ${active ? "text-brand" : "text-emerald-deep/80"}`}>{children}</span>
    </Link>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "true" : undefined}
      className={`inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-bold ring-1 transition ${active ? "bg-gradient-to-b from-gold-light to-gold text-emerald-deep ring-gold-dark/30" : "bg-white text-charcoal ring-mist hover:ring-brand/40"}`}>
      {children}
    </Link>
  );
}

function Sel({ id, name, label, defaultValue, disabled, className = "", children }: { id: string; name: string; label: string; defaultValue: string | number; disabled?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <select id={id} name={name} defaultValue={defaultValue} disabled={disabled} className={`${field} disabled:bg-mist/40 disabled:text-charcoal/40`}>{children}</select>
      <ChevronDown className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal/50" aria-hidden />
    </div>
  );
}

function Radio({ name, value, checked, children }: { name: string; value: string; checked: boolean; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-charcoal/80">
      <input type="radio" name={name} value={value} defaultChecked={checked} className="h-4 w-4 accent-brand" />{children}
    </label>
  );
}

function Money({ name, label, value }: { name: string; label: string; value?: number }) {
  return (
    <label className="relative block">
      <span className="sr-only">القيمة {label}</span>
      <input name={name} type="number" min={0} inputMode="numeric" placeholder={label} defaultValue={value} className="h-11 w-full rounded-xl border border-mist bg-white pe-10 ps-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
      <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-charcoal/45">د.ل</span>
    </label>
  );
}
