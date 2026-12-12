import Link from "next/link";
import { BadgeCheck, AlertTriangle, Package, Inbox, Repeat, Star, Plus, Sparkles } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { listOffers } from "@/server/services/offers";
import { listTransactions } from "@/server/services/transactions";
import { suggestionsFor } from "@/server/services/circles";
import { Card, Alert, LinkButton, StatusBadge, Badge, PageHeader } from "@/components/ui";
import { OFFER_STATUS, TX_STATUS, timeAgo, lyd } from "@/lib/format";

export const metadata = { title: "لوحتي" };

export default async function Dashboard() {
  const actor = await requireUser();
  const d = await load(async (q) => {
    const stats = (await q.one<{ active: number; drafts: number; trust: { avg_rating: string; review_count: number; completed_count: number } }>(
      `select (select count(*) from products where owner_id = $1 and status = 'active' and deleted_at is null)::int active,
              (select count(*) from products where owner_id = $1 and status = 'draft' and deleted_at is null)::int drafts,
              (select row_to_json(t) from user_trust t where t.user_id = $1) trust`, [actor.id]))!;
    return { stats, received: (await listOffers(q, actor, "received")).filter((o) => o.status === "pending").slice(0, 5),
      txs: await listTransactions(q, actor, "active"), suggestions: await suggestionsFor(q, actor, 3) };
  });
  const tiles = [
    [Package, "عروض نشطة", d.stats.active, "/dashboard/listings"], [Inbox, "عروض بانتظار ردك", d.received.length, "/dashboard/offers"],
    [Repeat, "عمليات جارية", d.txs.length, "/dashboard/transactions"], [Star, `تقييم (${d.stats.trust.review_count})`, Number(d.stats.trust.avg_rating) || "—", "/dashboard/reviews"],
  ] as const;
  return (
    <>
      <PageHeader title="ملخص الحساب" actions={<LinkButton href="/products/new" variant="gold"><Plus className="h-4 w-4" />أضف عرضاً</LinkButton>} />
      {!actor.phoneVerified ? <Alert tone="warn" className="mb-5"><AlertTriangle className="me-1 inline h-4 w-4" />رقم هاتفك غير موثق. <Link href="/verify-phone?send=1" className="font-bold underline">وثّقه الآن</Link> لتتمكن من النشر وتقديم العروض.</Alert>
        : <p className="mb-5 inline-flex items-center gap-1 text-sm text-brand"><BadgeCheck className="h-4 w-4" />هاتف موثق · {d.stats.trust.completed_count} تبادل مكتمل</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map(([I, l, v, h]) => (
          <Link key={l} href={h} className="rounded-2xl bg-white p-4 shadow-card hover:shadow-lift"><I className="h-5 w-5 text-gold-dark" /><p className="mt-2 text-2xl font-bold text-emerald-deep">{v}</p><p className="text-sm text-charcoal/60">{l}</p></Link>
        ))}
      </div>
      {d.stats.drafts > 0 && <Alert tone="info" className="mt-5">لديك {d.stats.drafts} مسودة غير منشورة. <Link href="/dashboard/listings?tab=draft" className="font-bold underline">أكملها</Link></Alert>}
      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-bold">عروض تنتظر ردك</h2>
          {d.received.length ? <ul className="space-y-2">{d.received.map((o) => (
            <li key={o.id}><Link href={`/offers/${o.id}`} className="flex items-center justify-between gap-2 rounded-xl bg-ivory p-3 hover:bg-brand-50">
              <span className="min-w-0"><span className="block truncate font-semibold">{o.product_title}</span><span className="text-xs text-charcoal/60">من {o.from_name} · {timeAgo(o.created_at)}</span></span>
              <StatusBadge map={OFFER_STATUS} status={o.status} /></Link></li>))}</ul> : <p className="text-sm text-charcoal/55">لا توجد عروض جديدة.</p>}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-bold">عمليات تبادل جارية</h2>
          {d.txs.length ? <ul className="space-y-2">{d.txs.map((t) => (
            <li key={t.id}><Link href={`/transactions/${t.id}`} className="flex items-center justify-between gap-2 rounded-xl bg-ivory p-3 hover:bg-brand-50">
              <span className="min-w-0"><span className="block truncate font-semibold">{t.titles.join(" ⇄ ")}</span><span className="text-xs text-charcoal/60">مع {t.others.join("، ")}</span></span>
              <StatusBadge map={TX_STATUS} status={t.status} /></Link></li>))}</ul> : <p className="text-sm text-charcoal/55">لا توجد عمليات جارية.</p>}
        </Card>
      </div>
      {d.suggestions.length > 0 && (
        <Card className="mt-6 p-5">
          <h2 className="mb-3 flex items-center gap-2 font-bold"><Sparkles className="h-4 w-4 text-gold-dark" />قد يناسبك هذا العرض</h2>
          <div className="grid gap-3 md:grid-cols-3">{d.suggestions.map((s) => (
            <Link key={s.theirs.id} href={`/products/${s.theirs.id}`} className="rounded-xl border border-mist p-3 hover:border-brand/40">
              <p className="font-semibold">{s.theirs.title}</p><p className="text-xs text-charcoal/60">{lyd(s.theirs.value)} · مقابل «{s.mine.title}»</p>
              {s.mutual && <Badge tone="green" className="mt-1">تطابق متبادل</Badge>}</Link>))}</div>
        </Card>
      )}
    </>
  );
}
