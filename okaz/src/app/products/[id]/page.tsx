import Link from "next/link";
import type { Metadata } from "next";
import { MapPin, Calendar, Eye, Repeat, Coins, Users, Heart, MessageCircle, Sparkles, BadgeCheck, Phone, Pencil, Archive, RotateCcw, Star, Package } from "lucide-react";
import { load } from "@/server/web";
import { getProduct, isSaved, recordView } from "@/server/services/products";
import { matchesForProduct } from "@/server/services/circles";
import { listPlans } from "@/server/services/monetization";
import { Gallery } from "@/components/Gallery";
import { ReportDialog } from "@/components/ReportDialog";
import { Badge, Card, Stars, Avatar, btn, StatusBadge, DemoBadge, Alert } from "@/components/ui";
import { SubmitButton, ConfirmSubmit } from "@/components/ui/client";
import { toggleSaveAction, productStatusAction } from "@/app/actions/products";
import { startChatAction } from "@/app/actions/social";
import { CONDITION_LABEL, KIND_LABEL, PRODUCT_STATUS, SELLER_LABEL, dateAr, lyd, timeAgo } from "@/lib/format";
import { FeatureForm } from "./FeatureForm";
import { guest } from "@/server/db";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await guest((q) => q.one<{ title: string; description: string }>(`select title, description from products where id::text = $1 and status = 'active'`, [id])).catch(() => null);
  return p ? { title: p.title, description: p.description.slice(0, 160) } : { title: "عرض" };
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await load(async (q, actor) => {
    const p = await getProduct(q, id, actor);
    const isOwner = actor?.id === p.owner_id;
    if (!isOwner) await recordView(q, id);
    return {
      p, actor, isOwner,
      saved: actor ? await isSaved(q, actor.id, id) : false,
      matches: isOwner ? await matchesForProduct(q, id, 4) : [],
      plans: isOwner ? await listPlans(q, "featured") : [],
      phone: (await q.one<{ phone: string | null }>(`select case when p.show_phone then u.phone end phone from users u join user_profiles p on p.user_id = u.id where u.id = $1`, [p.owner_id]))?.phone,
    };
  });
  const { p, actor, isOwner } = d;
  const offerHref = actor ? `/products/${p.id}/offer` : `/login?next=/products/${p.id}/offer`;
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <nav className="mb-4 text-sm text-charcoal/55" aria-label="مسار التنقل">
        <Link href="/" className="hover:text-brand">الرئيسية</Link> / <Link href={`/explore?category=${p.category_slug}`} className="hover:text-brand">{p.category_name}</Link> / <span className="text-charcoal">{p.title}</span>
      </nav>
      {p.status !== "active" && (
        <Alert tone={p.status === "hidden" ? "error" : "warn"} className="mb-4">
          حالة العرض: <StatusBadge map={PRODUCT_STATUS} status={p.status} /> {p.moderation_note && `— ${p.moderation_note}`}
          {p.status === "draft" && isOwner && <Link href={`/products/${p.id}/edit?step=${p.draft_step}`} className="ms-2 font-bold underline">أكمل المسودة</Link>}
        </Alert>
      )}
      <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <Gallery images={p.images} title={p.title} />
          <Card className="mt-6 p-6">
            <h2 className="mb-3 text-lg font-bold">الوصف</h2>
            <p className="whitespace-pre-line leading-8 text-charcoal/85">{p.description}</p>
            <dl className="mt-6 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <Info k="نوع العرض" v={KIND_LABEL[p.kind]} />
              <Info k="التصنيف" v={`${p.category_name ?? "—"}${p.subcategory_name ? ` / ${p.subcategory_name}` : ""}`} />
              {p.condition !== "not_applicable" && <Info k="الحالة" v={CONDITION_LABEL[p.condition]} />}
              {p.quantity > 1 && <Info k="الكمية المتاحة" v={String(p.quantity)} />}
              <Info k="قابل للتفاوض" v={p.negotiable ? "نعم" : "لا"} />
              <Info k="تاريخ النشر" v={dateAr(p.published_at ?? p.created_at)} />
            </dl>
          </Card>
        </div>

        <div className="space-y-5">
          <Card className="p-6">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="green">{KIND_LABEL[p.kind]}</Badge>
              {p.is_featured && <Badge tone="gold"><Star className="h-3 w-3 fill-current" />مميز</Badge>}
              <DemoBadge show={p.is_demo} />
            </div>
            <h1 className="mt-3 text-2xl font-bold leading-snug text-emerald-deep md:text-3xl">{p.title}</h1>
            <p className="mt-3 text-3xl font-bold text-brand">{lyd(p.estimated_value)}<span className="ms-2 text-sm font-normal text-charcoal/55">قيمة تقديرية — ليست سعر بيع</span></p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-charcoal/60">
              {p.city_name && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" />{p.city_name}{p.district_name && ` — ${p.district_name}`}</span>}
              <span className="inline-flex items-center gap-1"><Calendar className="h-4 w-4" />{timeAgo(p.published_at ?? p.created_at)}</span>
              <span className="inline-flex items-center gap-1"><Eye className="h-4 w-4" />{p.view_count} مشاهدة</span>
            </div>

            <div className="mt-5 rounded-xl bg-ivory p-4">
              <h2 className="flex items-center gap-2 font-bold text-emerald-deep"><Repeat className="h-4 w-4 text-gold-dark" />ماذا يريد مقابل هذا العرض؟</h2>
              {p.wanted_description && <p className="mt-2 text-charcoal/85">{p.wanted_description}</p>}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {p.wanted.map((w) => <Badge key={w.id} tone="gray">{w.category_name ?? w.keywords}</Badge>)}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.accepts_direct && <Badge tone="green"><Repeat className="h-3 w-3" />تبادل مباشر</Badge>}
                {p.accepts_cash_difference && <Badge tone="gold"><Coins className="h-3 w-3" />يقبل فرق قيمة اختياري</Badge>}
                {p.accepts_multi_party && <Badge tone="blue"><Users className="h-3 w-3" />يقبل دائرة عكاظ</Badge>}
              </div>
            </div>

            {isOwner ? (
              <div className="mt-5 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <Link href={`/products/${p.id}/edit?step=1`} className={btn("outline")}><Pencil className="h-4 w-4" />تعديل</Link>
                  {p.status === "active" && <form action={productStatusAction}><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="to" value="archived" /><ConfirmSubmit variant="ghost" className="w-full" title="أرشفة العرض؟" body="سيختفي من السوق وتُغلق العروض المعلقة عليه.">
                    <Archive className="h-4 w-4" />أرشفة</ConfirmSubmit></form>}
                  {p.status === "archived" && <form action={productStatusAction}><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="to" value="active" /><SubmitButton variant="subtle" className="w-full"><RotateCcw className="h-4 w-4" />إعادة النشر</SubmitButton></form>}
                </div>
                <Link href="/dashboard/offers?box=received" className={btn("subtle", "md", "w-full")}>العروض المستلمة على عروضي</Link>
                {p.status === "active" && d.plans.length > 0 && !p.is_featured && <FeatureForm productId={p.id} plans={d.plans.map((x) => ({ code: x.code, name: x.name_ar, price: x.price }))} />}
              </div>
            ) : (
              <div className="mt-5 space-y-2">
                {p.status === "active" && <Link href={offerHref} className={btn("primary", "lg", "w-full")}><Sparkles className="h-5 w-5" />قدّم عرض تبادل</Link>}
                <div className="grid grid-cols-2 gap-2">
                  {actor ? (
                    <form action={startChatAction}><input type="hidden" name="userId" value={p.owner_id} /><input type="hidden" name="productId" value={p.id} />
                      <SubmitButton variant="outline" className="w-full"><MessageCircle className="h-4 w-4" />راسل صاحب العرض</SubmitButton></form>
                  ) : <Link href={`/login?next=/products/${p.id}`} className={btn("outline")}><MessageCircle className="h-4 w-4" />راسل صاحب العرض</Link>}
                  {actor ? (
                    <form action={toggleSaveAction}><input type="hidden" name="productId" value={p.id} />
                      <SubmitButton variant={d.saved ? "subtle" : "ghost"} className="w-full"><Heart className={`h-4 w-4 ${d.saved ? "fill-brand" : ""}`} />{d.saved ? "محفوظ" : "حفظ"}</SubmitButton></form>
                  ) : <Link href={`/login?next=/products/${p.id}`} className={btn("ghost")}><Heart className="h-4 w-4" />حفظ</Link>}
                </div>
                {actor && <div className="pt-1 text-center"><ReportDialog targetType="product" targetId={p.id} label="الإبلاغ عن هذا العرض" /></div>}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <h2 className="mb-4 font-bold">صاحب العرض</h2>
            <Link href={p.business_slug ? `/stores/${p.business_slug}` : `/users/${p.owner_id}`} className="flex items-center gap-3 hover:opacity-90">
              <Avatar name={p.business_name ?? p.owner_name} src={p.owner_avatar} size={52} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 font-bold">{p.business_name ?? p.owner_name}{p.business_verified && <BadgeCheck className="h-4 w-4 text-brand" aria-label="متجر موثق" />}</p>
                <p className="text-sm text-charcoal/60">{SELLER_LABEL[p.owner_type]} · عضو منذ {dateAr(p.owner_joined)}</p>
              </div>
            </Link>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <Trust v={<span className="inline-flex items-center gap-1">{Number(p.avg_rating) || "—"}<Star className="h-4 w-4 fill-gold text-gold" /></span>} k={`${p.review_count} تقييم`} />
              <Trust v={p.completed_count} k="تبادل مكتمل" />
              <Trust v={p.owner_verified_phone ? <BadgeCheck className="mx-auto h-5 w-5 text-brand" /> : "—"} k={p.owner_verified_phone ? "هاتف موثق" : "هاتف غير موثق"} />
            </div>
            {Number(p.avg_rating) > 0 && <div className="mt-3 flex justify-center"><Stars value={Number(p.avg_rating)} /></div>}
            {d.phone && actor && <p className="mt-4 flex items-center justify-center gap-2 text-sm"><Phone className="h-4 w-4 text-brand" /><span dir="ltr">{d.phone}</span></p>}
            {p.owner_is_demo && <p className="mt-3 text-center text-xs text-gold-dark">حساب تجريبي لعرض إمكانيات المنصة — ليس إعلاناً حقيقياً</p>}
          </Card>

          {isOwner && d.matches.length > 0 && (
            <Card className="p-6">
              <h2 className="mb-3 flex items-center gap-2 font-bold"><Sparkles className="h-4 w-4 text-gold-dark" />عروض تطابق ما تريده</h2>
              <ul className="space-y-3">
                {d.matches.map((m) => (
                  <li key={m.theirs.id}><Link href={`/products/${m.theirs.id}`} className="block rounded-xl border border-mist p-3 hover:border-brand/40">
                    <span className="flex items-center justify-between gap-2 font-semibold">{m.theirs.title}{m.mutual && <Badge tone="green">متبادل</Badge>}</span>
                    <span className="text-xs text-charcoal/60">{m.theirs.ownerName} · {lyd(m.theirs.value)} · {m.reasons[0]}</span>
                  </Link></li>
                ))}
              </ul>
            </Card>
          )}
          {isOwner && <p className="flex items-center gap-1 text-xs text-charcoal/50"><Package className="h-3.5 w-3.5" />هذا عرضك — يراه الآخرون كما في الأعلى</p>}
        </div>
      </div>
    </div>
  );
}

const Info = ({ k, v }: { k: string; v: string }) => <div><dt className="text-charcoal/55">{k}</dt><dd className="font-semibold">{v}</dd></div>;
const Trust = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="rounded-xl bg-ivory p-2.5"><div className="text-lg font-bold text-emerald-deep">{v}</div><div className="text-xs text-charcoal/60">{k}</div></div>;
