import Link from "next/link";
import { BadgeCheck, MapPin, Star, Store } from "lucide-react";
import { load } from "@/server/web";
import { getPublicProfile } from "@/server/services/users";
import { searchProducts } from "@/server/services/products";
import { listReviewsFor } from "@/server/services/reviews";
import { ProductGrid } from "@/components/ProductCard";
import { ReviewList } from "@/components/ReviewList";
import { ReportDialog } from "@/components/ReportDialog";
import { Avatar, Badge, Card, Empty } from "@/components/ui";
import { ACCOUNT_LABEL, dateAr } from "@/lib/format";

export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await load(async (q, actor) => ({ u: await getPublicProfile(q, id), products: (await searchProducts(q, { owner: id }, 48)).items, reviews: await listReviewsFor(q, id), actor }));
  const { u } = d;
  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <Card className="flex flex-wrap items-center gap-5 p-6">
        <Avatar name={u.display_name} src={u.avatar_url} size={80} />
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-emerald-deep">{u.display_name}{u.is_demo && <Badge tone="gold">حساب تجريبي</Badge>}</h1>
          <p className="mt-1 flex flex-wrap gap-3 text-sm text-charcoal/60"><span>{ACCOUNT_LABEL[u.account_type]}</span>{u.city_name && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{u.city_name}</span>}<span>عضو منذ {dateAr(u.created_at)}</span></p>
          {u.bio && <p className="mt-2 text-charcoal/80">{u.bio}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {u.phone_verified && <Badge tone="green"><BadgeCheck className="h-3.5 w-3.5" />رقم هاتف موثق</Badge>}
            {u.business && <Link href={`/stores/${u.business.slug}`}><Badge tone={u.business.verified ? "green" : "gray"}><Store className="h-3.5 w-3.5" />{u.business.name}{u.business.verified && " — موثق"}</Badge></Link>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl bg-ivory px-4 py-3"><p className="flex items-center justify-center gap-1 text-xl font-bold">{Number(u.avg_rating) || "—"}<Star className="h-4 w-4 fill-gold text-gold" /></p><p className="text-xs text-charcoal/60">{u.review_count} تقييم</p></div>
          <div className="rounded-xl bg-ivory px-4 py-3"><p className="text-xl font-bold">{u.completed_count}</p><p className="text-xs text-charcoal/60">تبادل مكتمل</p></div>
        </div>
        {d.actor && d.actor.id !== u.id && <ReportDialog targetType="user" targetId={u.id} label="الإبلاغ عن الحساب" />}
      </Card>
      <h2 className="mb-3 mt-8 text-lg font-bold">العروض النشطة</h2>
      {d.products.length ? <ProductGrid items={d.products} signedIn={!!d.actor} /> : <Empty title="لا توجد عروض نشطة" />}
      <h2 className="mb-3 mt-8 text-lg font-bold">التقييمات</h2>
      {d.reviews.length ? <ReviewList items={d.reviews} /> : <Empty title="لا توجد تقييمات بعد" />}
    </div>
  );
}
