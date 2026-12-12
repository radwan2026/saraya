import Link from "next/link";
import { MapPin, Repeat, Sparkles, Coins, Users, Star } from "lucide-react";
import type { ProductCard as P } from "@/server/services/products";
import { Badge, DemoBadge, btn } from "@/components/ui";
import { CONDITION_LABEL, KIND_LABEL, SELLER_LABEL, lyd, timeAgo } from "@/lib/format";

export function ProductCard({ p, signedIn = true }: { p: P; signedIn?: boolean }) {
  const offerHref = signedIn ? `/products/${p.id}/offer` : `/login?next=/products/${p.id}/offer`;
  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-mist bg-white shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">
      <Link href={`/products/${p.id}`} className="relative block aspect-[4/3] overflow-hidden bg-mist" tabIndex={-1} aria-hidden>
        {p.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        ) : (
          <div className="grid h-full place-items-center bg-gradient-to-br from-brand to-emerald-deep text-4xl text-gold">{KIND_LABEL[p.kind]}</div>
        )}
        <div className="absolute inset-x-2 top-2 flex flex-wrap gap-1">
          {p.is_featured && <Badge tone="dark" className="!bg-gold !text-emerald-deep !ring-gold"><Star className="h-3 w-3 fill-current" />مميز</Badge>}
          <Badge tone="gray" className="!bg-white/90">{KIND_LABEL[p.kind]}</Badge>
          <DemoBadge show={p.is_demo} />
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-3.5">
        <h3 className="line-clamp-2 font-bold leading-snug text-charcoal">
          <Link href={`/products/${p.id}`} className="hover:text-brand">{p.title}</Link>
        </h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-charcoal/60">
          {p.city_name && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{p.city_name}{p.district_name ? ` — ${p.district_name}` : ""}</span>}
          {p.condition !== "not_applicable" && <span>{CONDITION_LABEL[p.condition]}</span>}
        </div>
        <p className="mt-2 text-lg font-bold text-brand">{lyd(p.estimated_value)} <span className="text-xs font-normal text-charcoal/50">قيمة تقديرية</span></p>
        {p.wanted_description && <p className="mt-1 line-clamp-1 text-xs text-charcoal/70"><Repeat className="me-1 inline h-3.5 w-3.5 text-gold-dark" />يريد: {p.wanted_description}</p>}
        <div className="mt-2 flex flex-wrap gap-1">
          {p.accepts_direct && <Badge tone="green"><Repeat className="h-3 w-3" />مباشر</Badge>}
          {p.accepts_cash_difference && <Badge tone="gold"><Coins className="h-3 w-3" />فرق قيمة</Badge>}
          {p.accepts_multi_party && <Badge tone="blue"><Users className="h-3 w-3" />دائرة</Badge>}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3 text-xs text-charcoal/55">
          <span className="truncate">{p.business_name ?? p.owner_name} · {SELLER_LABEL[p.owner_type]}</span>
          <time dateTime={new Date(p.published_at ?? p.created_at).toISOString()}>{timeAgo(p.published_at ?? p.created_at)}</time>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href={`/products/${p.id}`} className={btn("outline", "sm")}>التفاصيل</Link>
          {p.status === "active" && <Link href={offerHref} className={btn("primary", "sm")}><Sparkles className="h-3.5 w-3.5" />قدّم عرضاً</Link>}
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ items, signedIn }: { items: P[]; signedIn: boolean }) {
  return <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{items.map((p) => <ProductCard key={p.id} p={p} signedIn={signedIn} />)}</div>;
}

export function ProductGridSkeleton({ n = 8 }: { n?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-2xl border border-mist bg-white">
          <div className="aspect-[4/3] animate-pulse bg-mist" />
          <div className="space-y-2 p-4"><div className="h-4 w-3/4 animate-pulse rounded bg-mist" /><div className="h-3 w-1/2 animate-pulse rounded bg-mist" /><div className="h-5 w-1/3 animate-pulse rounded bg-mist" /></div>
        </div>
      ))}
    </div>
  );
}
