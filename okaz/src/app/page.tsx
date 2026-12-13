import Link from "next/link";
import { cookies } from "next/headers";
import {
  ArrowLeft, Camera, Search, Handshake, ShieldCheck, RefreshCcw, Store, Sparkles, BadgeCheck, PlusCircle, LayoutGrid,
  MapPin, ChevronDown, Users, Infinity as InfinityIcon, PlayCircle, Megaphone,
} from "lucide-react";
import { load } from "@/server/web";
import { homeSections } from "@/server/services/products";
import { listCategories, listCities } from "@/server/services/taxonomy";
import { listStores } from "@/server/services/stores";
import { activeBanners } from "@/server/services/admin";
import { suggestionsFor } from "@/server/services/circles";
import { ProductGrid } from "@/components/ProductCard";
import { CategoryIcon } from "@/components/CategoryIcon";
import { LinkButton, Badge, Stars, Empty } from "@/components/ui";
import { lyd } from "@/lib/format";

export default async function Home() {
  const citySlug = (await cookies()).get("okaz_city")?.value;
  const data = await load(async (q, actor) => {
    const city = citySlug ? await q.one<{ id: number; name_ar: string }>(`select id, name_ar from cities where slug = $1`, [citySlug]) : null;
    const [sections, cats, cities, stores, banners, suggestions] = await Promise.all([
      homeSections(q, city?.id), listCategories(q), listCities(q), listStores(q, { limit: 4 }), activeBanners(q), actor ? suggestionsFor(q, actor, 4) : [],
    ]);
    return { sections, cats, cities, stores, banners, suggestions, city, actor };
  });
  const signedIn = !!data.actor;
  const { sections } = data;
  const addHref = signedIn ? "/products/new" : "/register";

  return (
    <>
      {/* ───────── Hero ───────── */}
      <section className="relative overflow-hidden bg-emerald-deep text-white">
        {/* Artwork: full-bleed on mobile (top), left two-thirds on desktop with a fade into the brand green */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/hero-tripoli.webp" alt="" aria-hidden width={1460} height={470} fetchPriority="high"
          className="h-52 w-full object-cover object-[35%_50%] sm:h-64 md:absolute md:inset-y-0 md:left-0 md:h-full md:w-[72%] md:object-center" />
        <div aria-hidden className="absolute inset-0 hidden bg-gradient-to-l from-emerald-deep from-[30%] via-emerald-deep/80 via-[42%] to-transparent to-[64%] md:block" />
        <div aria-hidden className="absolute inset-x-0 top-36 h-20 bg-gradient-to-b from-transparent to-emerald-deep sm:top-44 md:hidden" />
        <div aria-hidden className="pattern-okaz absolute inset-0 opacity-30 md:start-0 md:w-[40%]" />
        {/* Gold swoosh */}
        <svg aria-hidden viewBox="0 0 600 220" className="pointer-events-none absolute -bottom-2 end-0 hidden w-[46%] md:block" preserveAspectRatio="none">
          <path d="M600 40 C 460 170 250 210 0 205" fill="none" stroke="url(#gs)" strokeWidth="10" strokeLinecap="round" />
          <path d="M600 85 C 480 185 300 215 90 220" fill="none" stroke="url(#gs)" strokeWidth="3" strokeLinecap="round" opacity=".6" />
          <defs><linearGradient id="gs" x1="0" x2="1"><stop offset="0" stopColor="#D9B36C" stopOpacity="0" /><stop offset=".55" stopColor="#F1E2BF" /><stop offset="1" stopColor="#B48E45" /></linearGradient></defs>
        </svg>

        <div className="relative mx-auto max-w-[1400px] px-4 pb-16 pt-2 md:flex md:min-h-[30rem] md:items-center md:pb-24 md:pt-10">
          <div className="max-w-xl md:w-[46%] md:max-w-none">
            <h1 className="text-[2.15rem] font-bold leading-[1.3] sm:text-5xl lg:text-6xl lg:leading-[1.25]">
              بدّل ما لديك…<br /><span className="bg-gradient-to-l from-gold via-gold-light to-gold bg-clip-text text-transparent">واحصل على ما تحتاجه</span>
            </h1>
            <p className="mt-4 text-base leading-8 text-white/85 md:text-lg">
              <strong className="font-bold text-white">عكاظ</strong> تجمعك بمن يبحث عن ما تملكه، وتفتح أمامك فرصاً جديدة للتبادل.
            </p>
            <p className="mt-1 text-sm text-gold-light/80">ما تملكه… قد يكون ما يحتاجه غيرك.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href={addHref} className="inline-flex h-12 items-center gap-2 rounded-full bg-gradient-to-b from-gold-light to-gold px-6 font-bold text-emerald-deep shadow-[0_8px_24px_rgba(217,179,108,.35)] ring-1 ring-gold-dark/30 transition hover:brightness-105">
                <PlusCircle className="h-5 w-5" />اعرض ما لديك
              </Link>
              <Link href="/explore" className="inline-flex h-12 items-center gap-2 rounded-full bg-white/5 px-6 font-bold text-white ring-1 ring-white/50 backdrop-blur transition hover:bg-white/15">
                <Search className="h-5 w-5" />اكتشف العروض
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1400px] px-4">
        {/* ───────── Search bar (overlaps hero) ───────── */}
        <form action="/explore" role="search" className="relative z-10 mx-auto -mt-9 flex max-w-5xl flex-col gap-2 rounded-3xl bg-white p-2 shadow-lift ring-1 ring-mist md:flex-row md:items-center md:rounded-full">
          <label className="flex h-12 flex-1 items-center gap-2 px-3">
            <Search className="h-5 w-5 shrink-0 text-emerald-deep" aria-hidden />
            <span className="sr-only">بحث</span>
            <input name="q" placeholder="ابحث عن منتج أو خدمة…" className="h-full w-full bg-transparent text-charcoal placeholder:text-charcoal/45 focus:outline-none" />
          </label>
          <div className="grid grid-cols-2 gap-2 md:flex md:gap-0">
            <PillSelect name="category" label="التصنيف" icon={<LayoutGrid className="h-4 w-4 text-brand" />}>
              <option value="">جميع التصنيفات</option>
              {data.cats.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}
            </PillSelect>
            <PillSelect name="city" label="المدينة" defaultValue={citySlug ?? ""} icon={<MapPin className="h-4 w-4 text-brand" />}>
              <option value="">كل ليبيا</option>
              {data.cities.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}
            </PillSelect>
          </div>
          <button className="h-12 rounded-full bg-emerald-deep px-7 font-bold text-white transition hover:bg-brand">بحث</button>
        </form>

        {/* ───────── Categories ───────── */}
        <section aria-label="التصنيفات" className="mt-8">
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
            {data.cats.slice(0, 8).map((c) => (
              <li key={c.id}>
                <Link href={`/explore?category=${c.slug}`} className="group flex h-full flex-col items-center gap-2 rounded-2xl bg-white px-2 py-4 text-center text-[13px] font-bold leading-5 text-charcoal shadow-card ring-1 ring-mist transition hover:-translate-y-0.5 hover:shadow-lift hover:ring-brand/30">
                  <CategoryIcon name={c.icon} className="h-7 w-7 text-brand transition group-hover:text-emerald-deep" />
                  {c.name_ar}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/categories" className="flex h-full flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-brand to-emerald-deep px-2 py-4 text-center text-[13px] font-bold text-white shadow-lift transition hover:-translate-y-0.5">
                <LayoutGrid className="h-7 w-7" />المزيد
              </Link>
            </li>
          </ul>
        </section>

        {/* ───────── Trust strip ───────── */}
        <section aria-label="لماذا عكاظ" className="mt-6 flex flex-col gap-3 rounded-3xl bg-white/70 p-3 ring-1 ring-mist lg:flex-row lg:items-center lg:rounded-full lg:ps-6">
          <ul className="grid flex-1 grid-cols-2 gap-x-4 gap-y-3 py-1 text-sm font-bold text-charcoal sm:grid-cols-3 lg:flex lg:justify-between">
            <Trust icon={<ShieldCheck className="h-6 w-6 text-brand" />}>آمن وموثوق</Trust>
            <Trust icon={<RefreshCcw className="h-6 w-6 text-brand" />}>مقايضة مرنة</Trust>
            <Trust icon={<Users className="h-6 w-6 text-brand" />}>مجتمع متفاعل</Trust>
            <Trust icon={<LibyaFlag />}>دعم محلي</Trust>
            <Trust icon={<InfinityIcon className="h-6 w-6 text-gold-dark" />}>فرص لا تنتهي</Trust>
          </ul>
          <Link href="/how-it-works" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-emerald-deep px-5 text-sm font-bold text-white hover:bg-brand">
            <PlayCircle className="h-5 w-5 text-gold" />كيف تعمل عكاظ؟
          </Link>
        </section>

        {/* ───────── Circle banner + latest offers ───────── */}
        <section className="mt-10 grid gap-6 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <SectionHead title="أحدث العروض" icon={<Megaphone className="h-6 w-6 text-gold-dark" />} href="/explore" />
            {sections.latest.length
              ? <ProductGrid items={sections.latest.slice(0, 3)} signedIn={signedIn} cols="xl:grid-cols-3" />
              : <Empty title="لا توجد عروض بعد" body="كن أول من يعرض ما لديه في عكاظ." action={<LinkButton href="/products/new">أضف أول عرض</LinkButton>} />}
          </div>
          <Link href="/circles" className="group relative flex min-h-72 flex-col justify-between overflow-hidden rounded-3xl bg-emerald-deep p-6 text-white shadow-lift xl:mt-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/circle-handshake.webp" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-90 transition duration-500 group-hover:scale-105" />
            <div aria-hidden className="absolute inset-0 bg-gradient-to-l from-emerald-deep via-emerald-deep/80 to-emerald-deep/10" />
            <div className="relative">
              <Badge tone="gold" className="!bg-gold !text-emerald-deep">ميزة حصرية</Badge>
              <h2 className="mt-3 text-3xl font-bold">دائرة عكاظ</h2>
              <p className="mt-2 max-w-[16rem] font-semibold leading-7 text-white/90">تبادل متعدد الأطراف بسهولة وذكاء</p>
              <p className="mt-3 max-w-[17rem] text-sm leading-6 text-white/70">لا تجد من يريد ما لديك؟ نقترح سلسلة تبادل بين 3 أطراف أو أكثر — ولا تُعتمد إلا بموافقة الجميع.</p>
            </div>
            <span className="relative mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-gradient-to-b from-gold-light to-gold px-5 py-2.5 text-sm font-bold text-emerald-deep">
              <RefreshCcw className="h-4 w-4" />اكتشف المزيد
            </span>
          </Link>
        </section>

        {data.banners.length > 0 && (
          <section className="mt-10 grid gap-3 md:grid-cols-3" aria-label="إعلانات">
            {data.banners.map((b) => (
              <Link key={b.id} href={b.link_url} className="relative flex min-h-24 items-center overflow-hidden rounded-2xl bg-gradient-to-l from-gold-light to-ivory p-5 font-bold text-emerald-deep ring-1 ring-gold/30">
                {b.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={b.image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
                <span className="relative">{b.title}</span><Badge tone="gray" className="absolute end-2 top-2">إعلان</Badge>
              </Link>
            ))}
          </section>
        )}

        {data.suggestions.length > 0 && (
          <Section title="قد يناسبك هذا العرض" subtitle="اقتراحات مبنية على ما تريده مقابل عروضك" href="/circles">
            <div className="grid gap-3 md:grid-cols-2">
              {data.suggestions.map((s) => (
                <Link key={s.theirs.id} href={`/products/${s.theirs.id}`} className="flex items-start gap-3 rounded-2xl border border-mist bg-white p-4 shadow-card hover:border-brand/40">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand"><Sparkles className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{s.theirs.title}</span>
                    <span className="block text-sm text-charcoal/60">مقابل «{s.mine.title}» · {lyd(s.theirs.value)}</span>
                    <span className="mt-1 block text-xs text-brand">{s.reasons.slice(0, 2).join(" · ")}</span>
                  </span>
                  {s.mutual && <Badge tone="green">تطابق متبادل</Badge>}
                </Link>
              ))}
            </div>
          </Section>
        )}

        {sections.featured.length > 0 && <Section title="عروض مميزة" href="/explore?featured=1"><ProductGrid items={sections.featured.slice(0, 4)} signedIn={signedIn} /></Section>}
        {sections.latest.length > 3 && <Section title="المزيد من العروض" href="/explore"><ProductGrid items={sections.latest.slice(3, 7)} signedIn={signedIn} /></Section>}
        {data.city && (
          <Section title={`عروض قريبة منك في ${data.city.name_ar}`} href={`/explore?city=${citySlug}`}>
            {sections.nearby.length ? <ProductGrid items={sections.nearby.slice(0, 4)} signedIn={signedIn} /> : <Empty title="لا توجد عروض في مدينتك بعد" />}
          </Section>
        )}

        {/* ───────── How it works ───────── */}
        <section className="mt-16 rounded-3xl bg-white p-6 shadow-card ring-1 ring-mist md:p-10" aria-labelledby="how">
          <h2 id="how" className="text-center text-2xl font-bold text-emerald-deep md:text-3xl">كيف تعمل عكاظ؟</h2>
          <p className="mt-2 text-center text-charcoal/60">أربع خطوات بسيطة من «عندي» إلى «تم التبادل»</p>
          <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {([
              [Camera, "اعرض ما لديك", "صوّر منتجك أو صِف خدمتك وحدد ما تريده مقابله."],
              [Search, "ابحث عما تحتاجه", "تصفّح وفلتر حسب المدينة والتصنيف ونوع التبادل."],
              [Handshake, "قدّم عرض تبادل", "اختر من ممتلكاتك، أضف فرق قيمة اختيارياً، وتفاوض."],
              [ShieldCheck, "أكمل التبادل بثقة", "حدد موعد التسليم، أكّد الاستلام، ثم قيّم الطرف الآخر."],
            ] as const).map(([I, t, d], i) => (
              <li key={i} className="relative rounded-2xl bg-ivory p-5 ring-1 ring-gold/20">
                <span className="absolute end-4 top-3 text-4xl font-bold text-gold/45">{i + 1}</span>
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-deep text-gold"><I className="h-6 w-6" /></span>
                <h3 className="mt-3 font-bold">{t}</h3>
                <p className="mt-1 text-sm leading-6 text-charcoal/65">{d}</p>
              </li>
            ))}
          </ol>
        </section>

        {sections.services.length > 0 && <Section title="خدمات ومهارات" subtitle="تبادل خبرتك بما تحتاجه" href="/explore?kind=service"><ProductGrid items={sections.services.slice(0, 4)} signedIn={signedIn} /></Section>}

        {data.stores.length > 0 && (
          <Section title="متاجر مميزة" href="/stores">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.stores.map((s) => (
                <Link key={s.id} href={`/stores/${s.slug}`} className="rounded-2xl border border-mist bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">
                  <div className="flex items-center gap-3">
                    <span className="grid h-12 w-12 place-items-center rounded-xl bg-brand-50 text-brand">{s.logo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.logo_url} alt="" className="h-12 w-12 rounded-xl object-cover" /> : <Store className="h-6 w-6" />}</span>
                    <div className="min-w-0"><p className="truncate font-bold">{s.name}</p><p className="text-xs text-charcoal/55">{s.city_name} · {s.product_count} عرض</p></div>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    {s.verification_status === "verified" && <Badge tone="green"><BadgeCheck className="h-3 w-3" />موثق</Badge>}
                    {s.is_demo && <Badge tone="gold">تجريبي</Badge>}
                    <Stars value={Number(s.avg_rating)} size="h-3.5 w-3.5" />
                  </div>
                </Link>
              ))}
            </div>
          </Section>
        )}

        {!signedIn && (
          <section className="relative mt-14 overflow-hidden rounded-3xl bg-emerald-deep p-8 text-center text-white md:p-12">
            <div aria-hidden className="pattern-okaz absolute inset-0 opacity-40" />
            <div className="relative">
              <h2 className="text-2xl font-bold md:text-3xl">ابدأ التبادل اليوم — <span className="text-gold">التسجيل مجاني</span></h2>
              <p className="mt-2 text-white/75">أنشئ حسابك برقم هاتفك الليبي وانشر أول عرض خلال دقيقتين.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link href="/register" className="inline-flex h-12 items-center rounded-full bg-gradient-to-b from-gold-light to-gold px-7 font-bold text-emerald-deep">إنشاء حساب</Link>
                <Link href="/how-it-works" className="inline-flex h-12 items-center rounded-full px-7 font-bold text-white ring-1 ring-white/40 hover:bg-white/10">كيف تعمل؟</Link>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function PillSelect({ name, label, icon, defaultValue = "", children }: { name: string; label: string; icon: React.ReactNode; defaultValue?: string; children: React.ReactNode }) {
  return (
    <label className="relative flex h-12 min-w-0 items-center rounded-full bg-ivory md:me-2 md:w-48 md:bg-ivory/70">
      <span className="pointer-events-none absolute start-3">{icon}</span>
      <span className="sr-only">{label}</span>
      <select name={name} defaultValue={defaultValue} className="h-full w-full cursor-pointer appearance-none truncate rounded-full bg-transparent pe-8 ps-9 text-sm font-semibold text-charcoal focus:outline-none focus:ring-2 focus:ring-brand/30">
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute end-3 h-4 w-4 text-charcoal/50" aria-hidden />
    </label>
  );
}

function Trust({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return <li className="flex items-center gap-2">{icon}<span>{children}</span></li>;
}

function LibyaFlag() {
  return (
    <svg viewBox="0 0 48 24" className="h-5 w-8 overflow-hidden rounded-[3px] shadow-sm ring-1 ring-black/10" aria-hidden>
      <rect width="48" height="6" fill="#E70013" /><rect y="6" width="48" height="12" fill="#000" /><rect y="18" width="48" height="6" fill="#239E46" />
      <circle cx="23" cy="12" r="4" fill="#fff" /><circle cx="24.2" cy="12" r="3.3" fill="#000" />
      <path d="M27.6 12l-1.9.6 1.2-1.6v2l-1.2-1.6z" fill="#fff" />
    </svg>
  );
}

function SectionHead({ title, icon, href }: { title: string; icon?: React.ReactNode; href?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between">
      <h2 className="flex items-center gap-2 text-xl font-bold text-emerald-deep md:text-2xl">{icon}{title}</h2>
      {href && <Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">عرض الكل<ArrowLeft className="h-4 w-4" /></Link>}
    </div>
  );
}

function Section({ title, subtitle, href, children }: { title: string; subtitle?: string; href?: string; children: React.ReactNode }) {
  return (
    <section className="mt-12">
      <div className="mb-4 flex items-end justify-between">
        <div><h2 className="text-xl font-bold text-emerald-deep md:text-2xl">{title}</h2>{subtitle && <p className="text-sm text-charcoal/60">{subtitle}</p>}</div>
        {href && <Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">عرض الكل<ArrowLeft className="h-4 w-4" /></Link>}
      </div>
      {children}
    </section>
  );
}
