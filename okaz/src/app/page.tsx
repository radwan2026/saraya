import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowLeft, Camera, Search, Handshake, ShieldCheck, RefreshCcw, Store, Sparkles, BadgeCheck } from "lucide-react";
import { load } from "@/server/web";
import { homeSections } from "@/server/services/products";
import { listCategories } from "@/server/services/taxonomy";
import { listStores } from "@/server/services/stores";
import { activeBanners } from "@/server/services/admin";
import { suggestionsFor } from "@/server/services/circles";
import { ProductGrid } from "@/components/ProductCard";
import { CategoryIcon } from "@/components/CategoryIcon";
import { BrandMark } from "@/components/Logo";
import { LinkButton, Badge, Stars, Empty } from "@/components/ui";
import { lyd } from "@/lib/format";

export default async function Home() {
  const citySlug = (await cookies()).get("okaz_city")?.value;
  const data = await load(async (q, actor) => {
    const city = citySlug ? await q.one<{ id: number; name_ar: string }>(`select id, name_ar from cities where slug = $1`, [citySlug]) : null;
    const [sections, cats, stores, banners, suggestions] = await Promise.all([
      homeSections(q, city?.id), listCategories(q), listStores(q, { limit: 4 }), activeBanners(q), actor ? suggestionsFor(q, actor, 4) : [],
    ]);
    return { sections, cats, stores, banners, suggestions, city, actor };
  });
  const signedIn = !!data.actor;
  const { sections } = data;
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-emerald-deep text-ivory">
        <div className="pattern-okaz absolute inset-0 opacity-60" aria-hidden />
        <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 md:grid-cols-[1.2fr_1fr] md:py-20">
          <div>
            <Badge tone="gold" className="mb-5 !bg-gold/15 !text-gold !ring-gold/30">أول سوق ليبي منظم للمقايضة</Badge>
            <h1 className="text-4xl font-bold leading-[1.25] md:text-6xl">ما تملكه…<br /><span className="text-gold">قد يكون ما يحتاجه غيرك.</span></h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-ivory/80">اعرض منتجاتك وخدماتك ومهاراتك، وتبادلها مع آخرين في طرابلس وكل ليبيا — بدون اشتراط الدفع النقدي.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href={signedIn ? "/products/new" : "/register"} variant="gold" size="lg"><Camera className="h-5 w-5" />اعرض ما لديك</LinkButton>
              <LinkButton href="/explore" size="lg" className="!bg-white/10 !text-white hover:!bg-white/20 ring-1 ring-white/25"><Search className="h-5 w-5" />اكتشف ما تحتاجه</LinkButton>
            </div>
            <form action="/explore" className="mt-6 flex max-w-xl gap-2 md:hidden" role="search">
              <input name="q" aria-label="بحث" placeholder="ابحث عن أي شيء…" className="h-12 flex-1 rounded-xl border-0 px-4 text-charcoal" />
              <button className="h-12 rounded-xl bg-gold px-5 font-bold text-emerald-deep">بحث</button>
            </form>
          </div>
          <div className="relative mx-auto hidden aspect-square w-full max-w-sm md:block" aria-hidden>
            <div className="absolute inset-0 rounded-full border border-dashed border-gold/40 [animation:spin_60s_linear_infinite]" />
            <div className="absolute inset-8 grid place-items-center rounded-full bg-ivory shadow-2xl"><BrandMark className="h-48 w-48" /></div>
            {[["هاتف", "top-2 start-1/2"], ["أثاث", "bottom-10 start-0"], ["خدمة تصميم", "bottom-10 end-0"]].map(([t, pos]) => (
              <span key={t} className={`absolute ${pos} rounded-full bg-white px-3 py-1.5 text-sm font-bold text-emerald-deep shadow-lift`}>{t}</span>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4">
        {/* Categories */}
        <section className="-mt-7 relative z-10 grid grid-cols-3 gap-2 rounded-2xl bg-white p-3 shadow-lift sm:grid-cols-4 lg:grid-cols-11" aria-label="التصنيفات">
          {data.cats.map((c) => (
            <Link key={c.id} href={`/explore?category=${c.slug}`} className="flex flex-col items-center gap-1.5 rounded-xl p-2 text-center text-xs font-semibold text-charcoal/80 hover:bg-brand-50 hover:text-brand">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-ivory text-brand"><CategoryIcon name={c.icon} className="h-5 w-5" /></span>
              {c.name_ar}
            </Link>
          ))}
        </section>

        {data.banners.length > 0 && (
          <section className="mt-8 grid gap-3 md:grid-cols-3" aria-label="إعلانات">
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
        <Section title="أحدث العروض" href="/explore">
          {sections.latest.length ? <ProductGrid items={sections.latest} signedIn={signedIn} /> : <Empty title="لا توجد عروض بعد" body="كن أول من يعرض ما لديه في عكاظ." action={<LinkButton href="/products/new">أضف أول عرض</LinkButton>} />}
        </Section>
        {data.city && (
          <Section title={`عروض قريبة منك في ${data.city.name_ar}`} href={`/explore?city=${citySlug}`}>
            {sections.nearby.length ? <ProductGrid items={sections.nearby.slice(0, 4)} signedIn={signedIn} /> : <Empty title="لا توجد عروض في مدينتك بعد" />}
          </Section>
        )}

        {/* How it works */}
        <section className="mt-16 rounded-3xl bg-white p-6 shadow-card md:p-10" aria-labelledby="how">
          <h2 id="how" className="text-center text-2xl font-bold text-emerald-deep md:text-3xl">كيف تعمل عكاظ؟</h2>
          <p className="mt-2 text-center text-charcoal/60">أربع خطوات بسيطة من «عندي» إلى «تم التبادل»</p>
          <ol className="mt-8 grid gap-6 md:grid-cols-4">
            {[
              [Camera, "اعرض ما لديك", "صوّر منتجك أو صِف خدمتك وحدد ما تريده مقابله."],
              [Search, "ابحث عما تحتاجه", "تصفّح وفلتر حسب المدينة والتصنيف ونوع التبادل."],
              [Handshake, "قدّم عرض تبادل", "اختر من ممتلكاتك، أضف فرق قيمة اختيارياً، وتفاوض."],
              [ShieldCheck, "أكمل التبادل بثقة", "حدد موعد التسليم، أكّد الاستلام، ثم قيّم الطرف الآخر."],
            ].map(([Icon, t, d], i) => {
              const I = Icon as typeof Camera;
              return (
                <li key={i} className="relative rounded-2xl bg-ivory p-5">
                  <span className="absolute end-4 top-4 text-4xl font-bold text-gold/40">{i + 1}</span>
                  <I className="h-8 w-8 text-brand" />
                  <h3 className="mt-3 font-bold">{t as string}</h3>
                  <p className="mt-1 text-sm leading-6 text-charcoal/65">{d as string}</p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Circle */}
        <section className="mt-10 grid items-center gap-8 overflow-hidden rounded-3xl bg-gradient-to-l from-brand to-emerald-deep p-6 text-ivory md:grid-cols-2 md:p-10">
          <div>
            <Badge tone="gold" className="!bg-gold !text-emerald-deep">ميزة حصرية</Badge>
            <h2 className="mt-3 text-2xl font-bold md:text-3xl">دائرة عكاظ ⭕</h2>
            <p className="mt-3 leading-8 text-ivory/85">لا تجد من يريد ما لديك ويملك ما تريده؟ نقترح عليك سلسلة تبادل بين 3 أطراف أو أكثر، يحصل فيها كل طرف على ما يحتاجه — ولا تُعتمد إلا بموافقة الجميع.</p>
            <LinkButton href="/circles" variant="gold" className="mt-6"><RefreshCcw className="h-4 w-4" />اكتشف دوائرك</LinkButton>
          </div>
          <div className="mx-auto grid w-full max-w-sm grid-cols-3 items-center gap-2 text-center text-sm" aria-hidden>
            {[["أحمد", "📱 هاتف"], ["محمد", "🛋️ أثاث"], ["خالد", "🧊 ثلاجة"]].map(([n, i]) => (
              <div key={n} className="rounded-2xl bg-white/10 p-3 ring-1 ring-white/20"><div className="text-2xl">{i.split(" ")[0]}</div><div className="mt-1 font-bold">{n}</div><div className="text-xs text-ivory/70">يعطي {i.split(" ")[1]}</div></div>
            ))}
            <p className="col-span-3 mt-2 text-xs text-gold">أحمد ← أثاث · محمد ← ثلاجة · خالد ← هاتف</p>
          </div>
        </section>

        {sections.services.length > 0 && <Section title="خدمات ومهارات" subtitle="تبادل خبرتك بما تحتاجه" href="/explore?kind=service"><ProductGrid items={sections.services.slice(0, 4)} signedIn={signedIn} /></Section>}

        {data.stores.length > 0 && (
          <Section title="متاجر مميزة" href="/stores">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {data.stores.map((s) => (
                <Link key={s.id} href={`/stores/${s.slug}`} className="rounded-2xl border border-mist bg-white p-5 shadow-card hover:shadow-lift">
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
          <section className="mt-14 rounded-3xl border-2 border-dashed border-gold/50 bg-white p-8 text-center">
            <h2 className="text-2xl font-bold text-emerald-deep">ابدأ التبادل اليوم — التسجيل مجاني</h2>
            <p className="mt-2 text-charcoal/65">أنشئ حسابك برقم هاتفك الليبي وانشر أول عرض خلال دقيقتين.</p>
            <div className="mt-6 flex justify-center gap-3"><LinkButton href="/register" size="lg">إنشاء حساب</LinkButton><LinkButton href="/how-it-works" variant="outline" size="lg">كيف تعمل؟</LinkButton></div>
          </section>
        )}
      </div>
    </>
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
