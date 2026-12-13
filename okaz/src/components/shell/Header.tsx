import Link from "next/link";
import { cookies, headers } from "next/headers";
import { Bell, MessageCircle, Plus, Search, Home, Compass, LayoutGrid, Orbit, Store, UserRound, ChevronDown, LogIn, LayoutDashboard, ShieldCheck, LogOut, Heart, Settings } from "lucide-react";
import { Logo } from "@/components/Logo";
import { cx } from "@/components/ui";
import { getActor } from "@/server/auth/session";
import { tx, guest } from "@/server/db";
import { ctxOf } from "@/server/auth/actor";
import { unreadCounts } from "@/server/services/notifications";
import { listCities } from "@/server/services/taxonomy";
import { logoutAction } from "@/app/actions/auth";
import { LiveCount } from "./Realtime";
import { CitySelect } from "./CitySelect";

const NAV = [
  { href: "/", label: "الرئيسية", icon: Home },
  { href: "/explore", label: "اكتشف العروض", icon: Compass },
  { href: "/categories", label: "التصنيفات", icon: LayoutGrid },
  { href: "/circles", label: "دائرة عكاظ", icon: Orbit },
  { href: "/stores", label: "المتاجر", icon: Store },
] as const;

export async function Header() {
  const actor = await getActor();
  const [cities, counts] = await Promise.all([
    guest((q) => listCities(q)),
    actor ? tx(ctxOf(actor), (q) => unreadCounts(q, actor.id)) : null,
  ]);
  const city = (await cookies()).get("okaz_city")?.value ?? "";
  const path = (await headers()).get("x-okaz-path") ?? "/";
  const pathname = path.split("?")[0];
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const showSearch = pathname !== "/";

  return (
    <header className="sticky top-0 z-40 border-b border-mist/80 bg-white/95 shadow-[0_1px_12px_rgba(6,75,53,.05)] backdrop-blur">
      <div className="mx-auto flex h-[4.5rem] max-w-[1400px] items-center gap-3 px-4 lg:gap-5">
        <Link href="/" className="shrink-0" aria-label="الصفحة الرئيسية — عكاظ"><Logo className="h-11 w-auto lg:h-[3.3rem]" /></Link>
        <span className="hidden h-9 w-px bg-mist xl:block" aria-hidden />

        <nav className="hidden items-stretch gap-1 self-stretch xl:flex" aria-label="التنقل الرئيسي">
          {NAV.map(({ href, label, icon: I }) => (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined}
              className={cx("relative flex items-center gap-1.5 whitespace-nowrap px-2 text-[0.92rem] font-semibold transition-colors 2xl:px-2.5",
                isActive(href) ? "text-brand after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:bg-gold" : "text-charcoal/80 hover:text-brand")}>
              <I className="h-[1.15rem] w-[1.15rem]" aria-hidden />{label}
            </Link>
          ))}
        </nav>

        {showSearch && (
          <form action="/explore" className="relative hidden min-w-0 flex-1 md:block xl:hidden" role="search">
            <Search className="pointer-events-none absolute start-3.5 top-1/2 h-[1.1rem] w-[1.1rem] -translate-y-1/2 text-charcoal/45" aria-hidden />
            <input name="q" placeholder="ابحث عن منتج أو خدمة…" aria-label="بحث"
              className="h-11 w-full rounded-full border border-mist bg-ivory/60 pe-4 ps-10 text-sm focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20" />
            {city && <input type="hidden" name="city" value={city} />}
          </form>
        )}

        <div className="ms-auto flex items-center gap-2">
          <Link href={actor ? "/products/new" : "/register"}
            className="hidden h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-b from-[#E6C686] to-gold px-4 text-sm 2xl:px-5 font-bold text-emerald-deep shadow-[0_4px_14px_rgba(217,179,108,.45)] transition hover:brightness-105 sm:inline-flex">
            <Plus className="h-4 w-4" strokeWidth={2.6} />أضف عرضاً مجاناً
          </Link>
          <CitySelect cities={cities} value={city} back={path} className="hidden w-36 lg:block" />

          {actor ? (
            <>
              <Link href="/messages" className="relative grid h-11 w-11 place-items-center rounded-full text-charcoal/70 hover:bg-brand-50 hover:text-brand" aria-label="الرسائل">
                <MessageCircle className="h-5 w-5" /><LiveCount kind="messages" initial={counts?.messages ?? 0} />
              </Link>
              <Link href="/notifications" className="relative grid h-11 w-11 place-items-center rounded-full text-charcoal/70 hover:bg-brand-50 hover:text-brand" aria-label="الإشعارات">
                <Bell className="h-5 w-5" /><LiveCount kind="notifications" initial={counts?.notifications ?? 0} />
              </Link>
              <details className="group relative hidden md:block">
                <summary className="flex h-11 cursor-pointer list-none items-center gap-2 whitespace-nowrap rounded-full bg-emerald-deep pe-3 ps-4 text-sm font-bold text-white shadow-lift hover:bg-brand [&::-webkit-details-marker]:hidden">
                  <UserRound className="h-[1.1rem] w-[1.1rem]" />حسابي<ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                </summary>
                <div className="absolute end-0 top-full mt-2 w-60 overflow-hidden rounded-2xl border border-mist bg-white p-2 shadow-lift">
                  <p className="truncate px-3 pb-2 pt-1 text-xs text-charcoal/55">{actor.displayName}</p>
                  {[["/dashboard", "لوحتي", LayoutDashboard], ["/dashboard/listings", "عروضي وخدماتي", Store], ["/dashboard/saved", "المفضلة", Heart], ["/dashboard/settings", "الإعدادات", Settings]].map(([h, l, I]) => {
                    const Icon = I as typeof Home;
                    return <Link key={h as string} href={h as string} className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold hover:bg-brand-50 hover:text-brand"><Icon className="h-4 w-4" />{l as string}</Link>;
                  })}
                  {actor.isStaff && <Link href="/admin" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-gold-dark hover:bg-gold-light/40"><ShieldCheck className="h-4 w-4" />لوحة الإدارة</Link>}
                  <form action={logoutAction} className="mt-1 border-t border-mist pt-1"><button className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-charcoal/60 hover:bg-mist"><LogOut className="h-4 w-4" />تسجيل الخروج</button></form>
                </div>
              </details>
            </>
          ) : (
            <>
              <Link href="/login" className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-deep/70 px-4 text-sm font-bold text-emerald-deep hover:bg-brand-50"><LogIn className="h-4 w-4" />تسجيل الدخول</Link>
              <Link href="/register" className="hidden h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-deep px-4 text-sm font-bold text-white shadow-lift hover:bg-brand md:inline-flex xl:hidden 2xl:inline-flex"><UserRound className="h-4 w-4" />إنشاء حساب</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
