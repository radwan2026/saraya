import { BadgeCheck, MapPin, Phone, Mail, Globe, Store as StoreIcon, Star } from "lucide-react";
import { load } from "@/server/web";
import { getStoreBySlug } from "@/server/services/stores";
import { searchProducts } from "@/server/services/products";
import { listReviewsFor } from "@/server/services/reviews";
import { ProductGrid } from "@/components/ProductCard";
import { ReviewList } from "@/components/ReviewList";
import { ReportDialog } from "@/components/ReportDialog";
import { Badge, Card, Empty, Stars } from "@/components/ui";
import { dateAr } from "@/lib/format";

export default async function StorePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await load(async (q, actor) => {
    const s = await getStoreBySlug(q, slug);
    const all = await searchProducts(q, { business: s.id }, 60);
    return { s, products: all.items, reviews: await listReviewsFor(q, s.owner_id, 10), actor };
  });
  const { s } = d;
  const goods = d.products.filter((p) => !["service", "skill"].includes(p.kind)), services = d.products.filter((p) => ["service", "skill"].includes(p.kind));
  return (
    <div>
      <div className="pattern-okaz h-40 bg-gradient-to-l from-brand to-emerald-deep md:h-56">{s.cover_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.cover_url} alt="" className="h-full w-full object-cover" />}</div>
      <div className="mx-auto max-w-7xl px-4">
        <div className="-mt-12 flex flex-wrap items-end gap-4">
          <span className="grid h-24 w-24 place-items-center overflow-hidden rounded-3xl bg-white text-brand shadow-lift ring-4 ring-white">{s.logo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={s.logo_url} alt={`شعار ${s.name}`} className="h-full w-full object-cover" /> : <StoreIcon className="h-10 w-10" />}</span>
          <div className="pb-1">
            <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-emerald-deep">{s.name}{s.verification_status === "verified" && <Badge tone="green"><BadgeCheck className="h-3.5 w-3.5" />متجر موثق</Badge>}{s.is_demo && <Badge tone="gold">تجريبي</Badge>}</h1>
            <p className="flex flex-wrap items-center gap-3 text-sm text-charcoal/60">{s.kind === "company" ? "شركة" : "تاجر"}{s.city_name && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{s.city_name}</span>}
              <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 fill-gold text-gold" />{Number(s.avg_rating) || "—"} ({s.review_count})</span><span>{s.completed_count} تبادل مكتمل</span><span>منذ {dateAr(s.created_at)}</span></p>
          </div>
        </div>
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_300px]">
          <div>
            {d.products.length === 0 && <Empty title="لا توجد عروض نشطة حالياً" />}
            {goods.length > 0 && <section><h2 className="mb-3 text-lg font-bold">المنتجات والمعدات</h2><ProductGrid items={goods} signedIn={!!d.actor} /></section>}
            {services.length > 0 && <section className="mt-8"><h2 className="mb-3 text-lg font-bold">الخدمات</h2><ProductGrid items={services} signedIn={!!d.actor} /></section>}
            {d.reviews.length > 0 && <section className="mt-8"><h2 className="mb-3 text-lg font-bold">التقييمات</h2><ReviewList items={d.reviews} /></section>}
          </div>
          <aside className="space-y-4">
            <Card className="p-5">
              <h2 className="mb-2 font-bold">عن المتجر</h2>
              <p className="whitespace-pre-line text-sm leading-7 text-charcoal/75">{s.description ?? "—"}</p>
              {s.categories.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{s.categories.map((c) => <Badge key={c}>{c}</Badge>)}</div>}
              <ul className="mt-4 space-y-2 text-sm">
                {s.address && <li className="flex gap-2"><MapPin className="h-4 w-4 text-brand" />{s.address}</li>}
                {s.public_phone && <li className="flex gap-2"><Phone className="h-4 w-4 text-brand" /><span dir="ltr">{s.public_phone}</span></li>}
                {s.public_email && <li className="flex gap-2"><Mail className="h-4 w-4 text-brand" /><span dir="ltr">{s.public_email}</span></li>}
                {s.website && <li className="flex gap-2"><Globe className="h-4 w-4 text-brand" /><a href={s.website} rel="noopener noreferrer nofollow" target="_blank" className="text-brand underline" dir="ltr">{s.website.replace(/^https?:\/\//, "")}</a></li>}
              </ul>
              <div className="mt-3"><Stars value={Number(s.avg_rating)} /></div>
            </Card>
            {d.actor && <ReportDialog targetType="business" targetId={s.id} label="الإبلاغ عن المتجر" />}
          </aside>
        </div>
      </div>
    </div>
  );
}
