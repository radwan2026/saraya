/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { MapPin, Repeat, Star, Eye, Heart, ArrowLeftRight, Users } from "lucide-react";
import type { ProductCard as P } from "@/server/services/products";
import { DemoBadge, cx } from "@/components/ui";
import { CONDITION_LABEL, KIND_LABEL, lyd } from "@/lib/format";
import { toggleSaveAction } from "@/app/actions/products";

const isNew = (d: Date | null) => !!d && Date.now() - new Date(d).getTime() < 3 * 86400_000;

function TopBadge({ p }: { p: P }) {
  const base = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.72rem] font-bold shadow-sm";
  if (p.is_featured) return <span className={cx(base, "bg-gradient-to-b from-[#E8C885] to-gold text-emerald-deep")}><Star className="h-3 w-3 fill-current" />مميز</span>;
  if (isNew(p.published_at)) return <span className={cx(base, "bg-brand text-white")}>جديد</span>;
  if (p.condition !== "not_applicable") return <span className={cx(base, p.condition === "new" ? "bg-brand text-white" : "bg-gold text-emerald-deep")}>{CONDITION_LABEL[p.condition]}</span>;
  return <span className={cx(base, "bg-emerald-deep text-white")}>{KIND_LABEL[p.kind]}</span>;
}

export function ProductCard({ p, signedIn = true }: { p: P; signedIn?: boolean }) {
  const offerHref = signedIn ? `/products/${p.id}/offer` : `/login?next=/products/${p.id}/offer`;
  const accepts = p.wanted_categories.length ? p.wanted_categories.join("، ") : p.wanted_description;
  return (
    <article className="group flex flex-col overflow-hidden rounded-[1.1rem] border border-mist/90 bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <div className="relative">
        <Link href={`/products/${p.id}`} className="block aspect-[16/10] overflow-hidden bg-mist" tabIndex={-1} aria-hidden>
          {p.image_url
            ? <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
            : <div className="grid h-full place-items-center bg-gradient-to-br from-brand to-emerald-deep text-2xl font-bold text-gold">{KIND_LABEL[p.kind]}</div>}
        </Link>
        <div className="pointer-events-none absolute end-2.5 top-2.5 flex flex-col items-end gap-1"><TopBadge p={p} /><DemoBadge show={p.is_demo} /></div>
        {signedIn ? (
          <form action={toggleSaveAction} className="absolute start-2.5 top-2.5">
            <input type="hidden" name="productId" value={p.id} />
            <button aria-label={p.is_saved ? "إزالة من المفضلة" : "حفظ في المفضلة"} aria-pressed={p.is_saved}
              className="grid h-9 w-9 place-items-center rounded-full bg-white/95 text-charcoal/70 shadow-sm transition hover:scale-110 hover:text-red-500">
              <Heart className={cx("h-[1.1rem] w-[1.1rem]", p.is_saved && "fill-red-500 text-red-500")} />
            </button>
          </form>
        ) : (
          <Link href={`/login?next=/products/${p.id}`} aria-label="سجّل الدخول للحفظ في المفضلة" className="absolute start-2.5 top-2.5 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-charcoal/70 shadow-sm hover:text-red-500"><Heart className="h-[1.1rem] w-[1.1rem]" /></Link>
        )}
      </div>
      <div className="flex flex-1 flex-col px-4 pb-4 pt-3">
        <h3 className="line-clamp-1 text-[1.05rem] font-bold text-charcoal"><Link href={`/products/${p.id}`} className="hover:text-brand">{p.title}</Link></h3>
        <ul className="mt-2 space-y-1.5 text-[0.82rem] text-charcoal/75">
          <li className="flex items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0 fill-brand/15 text-brand" /><span className="truncate">{p.city_name ?? "ليبيا"}{p.district_name ? ` - ${p.district_name}` : ""}</span></li>
          <li className="flex items-center gap-1.5"><Repeat className="h-4 w-4 shrink-0 text-brand" /><span>القيمة التقديرية: <b className="font-bold text-charcoal">{lyd(p.estimated_value)}</b></span></li>
          {accepts && <li className="flex items-center gap-1.5"><ArrowLeftRight className="h-4 w-4 shrink-0 text-gold-dark" /><span className="truncate">أقبل: {accepts}</span></li>}
        </ul>
        {(p.accepts_cash_difference || p.accepts_multi_party) && (
          <div className="mt-2 flex flex-wrap gap-1 text-[0.68rem] font-semibold">
            {p.accepts_cash_difference && <span className="rounded-full bg-gold-light/60 px-2 py-0.5 text-gold-dark">يقبل فرق قيمة</span>}
            {p.accepts_multi_party && <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-brand"><Users className="h-3 w-3" />دائرة عكاظ</span>}
          </div>
        )}
        <div className="mt-auto grid grid-cols-2 gap-2 pt-3.5">
          <Link href={`/products/${p.id}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-emerald-deep text-[0.82rem] font-bold text-white transition hover:bg-brand"><Eye className="h-4 w-4" />عرض التفاصيل</Link>
          {p.status === "active"
            ? <Link href={offerHref} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-[#E8C885] to-gold text-[0.82rem] font-bold text-emerald-deep transition hover:brightness-105"><ArrowLeftRight className="h-4 w-4" />قدم عرض</Link>
            : <span className="inline-flex h-10 items-center justify-center rounded-full bg-mist text-[0.8rem] font-semibold text-charcoal/50">غير متاح</span>}
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ items, signedIn, cols = "xl:grid-cols-4" }: { items: P[]; signedIn: boolean; cols?: string }) {
  return <div className={cx("grid grid-cols-1 gap-4 min-[460px]:grid-cols-2 lg:grid-cols-3", cols)}>{items.map((p) => <ProductCard key={p.id} p={p} signedIn={signedIn} />)}</div>;
}

export function ProductGridSkeleton({ n = 8 }: { n?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 min-[460px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-[1.1rem] border border-mist bg-white">
          <div className="aspect-[16/10] animate-pulse bg-mist" />
          <div className="space-y-2 p-4"><div className="h-4 w-3/4 animate-pulse rounded bg-mist" /><div className="h-3 w-1/2 animate-pulse rounded bg-mist" /><div className="h-9 animate-pulse rounded-full bg-mist" /></div>
        </div>
      ))}
    </div>
  );
}
