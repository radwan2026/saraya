import Link from "next/link";
import { cookies } from "next/headers";
import { Bell, MessageCircle, Plus, Search, LayoutDashboard, ShieldCheck, LogOut, MapPin } from "lucide-react";
import { Logo } from "@/components/Logo";
import { btn } from "@/components/ui";
import { getActor } from "@/server/auth/session";
import { tx, guest } from "@/server/db";
import { ctxOf } from "@/server/auth/actor";
import { unreadCounts } from "@/server/services/notifications";
import { listCategories, listCities } from "@/server/services/taxonomy";
import { logoutAction, setCityAction } from "@/app/actions/auth";
import { CategoryIcon } from "@/components/CategoryIcon";
import { LiveCount } from "./Realtime";

export async function Header() {
  const actor = await getActor();
  const [cats, cities, counts] = await Promise.all([
    guest((q) => listCategories(q)),
    guest((q) => listCities(q)),
    actor ? tx(ctxOf(actor), (q) => unreadCounts(q, actor.id)) : null,
  ]);
  const city = (await cookies()).get("okaz_city")?.value ?? "";
  return (
    <header className="sticky top-0 z-40 border-b border-mist bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
        <Link href="/" className="shrink-0" aria-label="الصفحة الرئيسية — عكاظ"><Logo /></Link>
        <form action="/explore" className="relative hidden flex-1 md:block" role="search">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-charcoal/40" aria-hidden />
          <input name="q" placeholder="ابحث عن منتج، خدمة، أو ما تريد مقايضته…" aria-label="بحث"
            className="h-11 w-full rounded-xl border border-charcoal/10 bg-ivory ps-10 pe-28 text-[0.95rem] focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/20" />
          {city && <input type="hidden" name="city" value={city} />}
          <button className="absolute end-1.5 top-1.5 h-8 rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-emerald-deep">بحث</button>
        </form>
        <form action={setCityAction} className="hidden items-center lg:flex">
          <MapPin className="me-1 h-4 w-4 text-gold-dark" aria-hidden />
          <select name="city" defaultValue={city} aria-label="اختر المدينة" className="h-10 rounded-lg border-0 bg-transparent text-sm font-semibold text-charcoal focus:ring-2 focus:ring-brand/20">
            <option value="">كل ليبيا</option>
            {cities.map((c) => <option key={c.id} value={c.slug}>{c.name_ar}</option>)}
          </select>
          <button className="ms-1 rounded-md px-2 py-1 text-xs text-brand hover:bg-brand-50">تطبيق</button>
        </form>
        <div className="ms-auto flex items-center gap-1.5 md:ms-0">
          {actor ? (
            <>
              <Link href="/messages" className="relative grid h-10 w-10 place-items-center rounded-xl text-charcoal/70 hover:bg-mist" aria-label="الرسائل">
                <MessageCircle className="h-5 w-5" /><LiveCount kind="messages" initial={counts?.messages ?? 0} />
              </Link>
              <Link href="/notifications" className="relative grid h-10 w-10 place-items-center rounded-xl text-charcoal/70 hover:bg-mist" aria-label="الإشعارات">
                <Bell className="h-5 w-5" /><LiveCount kind="notifications" initial={counts?.notifications ?? 0} />
              </Link>
              {actor.isStaff && <Link href="/admin" className="hidden h-10 w-10 place-items-center rounded-xl text-charcoal/70 hover:bg-mist md:grid" aria-label="لوحة الإدارة" title="لوحة الإدارة"><ShieldCheck className="h-5 w-5" /></Link>}
              <Link href="/dashboard" className="hidden h-10 w-10 place-items-center rounded-xl text-charcoal/70 hover:bg-mist md:grid" aria-label="لوحتي" title="لوحتي"><LayoutDashboard className="h-5 w-5" /></Link>
              <form action={logoutAction} className="hidden md:block"><button className="grid h-10 w-10 place-items-center rounded-xl text-charcoal/50 hover:bg-mist" aria-label="تسجيل الخروج" title="تسجيل الخروج"><LogOut className="h-5 w-5" /></button></form>
            </>
          ) : (
            <Link href="/login" className={btn("ghost", "md")}>تسجيل الدخول</Link>
          )}
          <Link href={actor ? "/products/new" : "/register"} className={btn("gold", "md", "hidden sm:inline-flex")}><Plus className="h-4 w-4" />أضف عرضاً</Link>
        </div>
      </div>
      <nav className="no-scrollbar mx-auto flex max-w-7xl gap-1 overflow-x-auto px-3 pb-2" aria-label="التصنيفات">
        {cats.map((c) => (
          <Link key={c.id} href={`/explore?category=${c.slug}`} className="flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-charcoal/70 hover:bg-brand-50 hover:text-brand">
            <CategoryIcon name={c.icon} className="h-4 w-4" />{c.name_ar}
          </Link>
        ))}
        <Link href="/stores" className="shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-gold-dark hover:bg-gold-light/40">المتاجر</Link>
        <Link href="/circles" className="shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-brand hover:bg-brand-50">دائرة عكاظ</Link>
      </nav>
    </header>
  );
}
