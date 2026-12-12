import Link from "next/link";
import { LayoutDashboard, Package, Inbox, Repeat, Heart, BellRing, Star, Settings, Store, Receipt, MessageCircle, Bell, CircleDot } from "lucide-react";
import { requireUser } from "@/server/web";

const NAV = [
  ["/dashboard", "ملخص الحساب", LayoutDashboard], ["/dashboard/listings", "عروضي وخدماتي", Package], ["/dashboard/offers", "عروض التبادل", Inbox],
  ["/dashboard/transactions", "عمليات التبادل", Repeat], ["/circles", "دائرة عكاظ", CircleDot], ["/messages", "المحادثات", MessageCircle],
  ["/dashboard/saved", "المحفوظات", Heart], ["/dashboard/searches", "عمليات البحث المحفوظة", BellRing], ["/dashboard/reviews", "التقييمات", Star],
  ["/notifications", "الإشعارات", Bell], ["/dashboard/store", "متجري وفريقي", Store], ["/dashboard/billing", "الباقات والمدفوعات", Receipt], ["/dashboard/settings", "إعدادات الحساب", Settings],
] as const;

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireUser();
  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-32 lg:self-start">
        <div className="mb-3 hidden rounded-2xl bg-emerald-deep p-4 text-ivory lg:block">
          <p className="text-xs text-ivory/70">مرحباً</p><p className="font-bold">{actor.displayName}</p>
          {actor.isDemo && <p className="mt-1 text-xs text-gold">حساب تجريبي</p>}
        </div>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto rounded-2xl bg-white p-2 shadow-card lg:flex-col" aria-label="لوحة المستخدم">
          {NAV.map(([href, label, I]) => (
            <Link key={href} href={href} className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-charcoal/75 hover:bg-brand-50 hover:text-brand"><I className="h-4 w-4" />{label}</Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
