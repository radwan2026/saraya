import Link from "next/link";
import { LayoutDashboard, Users, Building2, Package, FolderTree, Inbox, Repeat, CircleDot, Flag, Gem, Megaphone, Wallet, MapPin, BarChart3, ShieldCheck, ScrollText, Settings } from "lucide-react";
import { requireStaffPerm } from "./_lib";

export const metadata = { title: { default: "لوحة الإدارة", template: "%s | إدارة عكاظ" }, robots: { index: false } };
const NAV = [
  ["/admin", "نظرة عامة", LayoutDashboard, null], ["/admin/users", "المستخدمون", Users, "users.manage"], ["/admin/businesses", "التجار والشركات", Building2, "businesses.verify"],
  ["/admin/products", "المنتجات والخدمات", Package, "products.moderate"], ["/admin/categories", "التصنيفات", FolderTree, "categories.manage"],
  ["/admin/offers", "عروض التبادل", Inbox, "offers.view"], ["/admin/transactions", "العمليات والنزاعات", Repeat, "transactions.manage"],
  ["/admin/circles", "دوائر عكاظ", CircleDot, "circles.view"], ["/admin/reports", "البلاغات", Flag, "reports.manage"],
  ["/admin/plans", "الباقات والاشتراكات", Gem, "subscriptions.manage"], ["/admin/ads", "الإعلانات", Megaphone, "ads.manage"],
  ["/admin/payments", "المدفوعات", Wallet, "payments.manage"], ["/admin/cities", "المدن والمناطق", MapPin, "cities.manage"],
  ["/admin/analytics", "التقارير والتحليلات", BarChart3, "analytics.view"], ["/admin/staff", "المشرفون والصلاحيات", ShieldCheck, "admins.manage"],
  ["/admin/audit", "سجل التدقيق", ScrollText, "audit.view"], ["/admin/settings", "إعدادات المنصة", Settings, "settings.manage"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const a = await requireStaffPerm();
  return (
    <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="lg:sticky lg:top-32 lg:self-start">
        <div className="mb-3 hidden rounded-2xl bg-charcoal p-4 text-ivory lg:block"><p className="text-xs text-gold">لوحة الإدارة</p><p className="font-bold">{a.displayName}</p>
          <p className="text-xs text-ivory/60">{a.roles.includes("super_admin") ? "مدير عام" : a.roles.includes("admin") ? "مشرف" : "مراقب محتوى"}</p></div>
        <nav className="no-scrollbar flex gap-1 overflow-x-auto rounded-2xl bg-white p-2 shadow-card lg:flex-col" aria-label="أقسام الإدارة">
          {NAV.filter(([, , , p]) => !p || a.permissions.includes(p)).map(([href, label, I]) => (
            <Link key={href} href={href} className="flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-charcoal/75 hover:bg-brand-50 hover:text-brand"><I className="h-4 w-4" />{label}</Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
