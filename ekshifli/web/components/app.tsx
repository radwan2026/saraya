"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "./icons";
import { Logo } from "./Logo";

export type User = {
  id: number; name: string; phone: string; role: string; city: string | null; unread: number;
  business: { id: number; kind: string; status: string; name: string } | null;
};
export type Meta = {
  cities: string[]; conditions: Record<string, string>; categories: Record<string, string>; specialties: Record<string, string>; ai: boolean;
  lights: Record<string, { name: string; color: string; urgency: string; desc: string }>;
  part_types: Record<string, { name: string; name_en: string; local: string[]; category: string }>;
  causes: Record<string, string>;
};
type Ctx = {
  user: User | null; ready: boolean; meta: Meta | null; refresh: () => Promise<void>; setUser: (u: User | null) => void;
  toast: (text: string, bad?: boolean) => void;
};
const AppContext = createContext<Ctx>(null!);
export const useApp = () => useContext(AppContext);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string; bad?: boolean }[]>([]);
  const refresh = useCallback(async () => {
    try {
      setUser(await api<User | null>("/auth/me"));
    } catch {
      /* بلا اتصال: نبقي الحالة الحالية */
    } finally {
      setReady(true);
    }
  }, []);
  const toast = useCallback((text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 4000);
  }, []);
  useEffect(() => {
    refresh();
    api<Meta>("/meta").then(setMeta).catch((e) => toast(e.message, true));
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => {});
  }, [refresh, toast]);
  const value = useMemo(() => ({ user, ready, meta, refresh, setUser, toast }), [user, ready, meta, refresh, toast]);
  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={t.bad ? "toast bad" : "toast"}>{t.text}</div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

/** يحوّل الزائر إلى صفحة الدخول ثم يعيده إلى مكانه. */
export function useRequireUser() {
  const { user, ready } = useApp();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (ready && !user) router.replace(`/login?next=${encodeURIComponent(path + window.location.search)}`);
  }, [ready, user, router, path]);
  return user;
}

const NAV = [["/diagnose", "اكشف على سيارتك"], ["/parts", "قطع الغيار"], ["/workshops", "الورش"], ["/guide", "دليل الأعطال"]];

export function Header() {
  const { user, ready } = useApp();
  const path = usePathname();
  const is = (href: string) => (path.startsWith(href) ? "page" : undefined);
  return (
    <header className="top">
      <a className="skip" href="#main">انتقل إلى المحتوى</a>
      <div className="wrap top-in">
        <Link href="/" aria-label="الصفحة الرئيسية"><Logo className="logo" /></Link>
        <nav className="nav" aria-label="الرئيسية">
          {NAV.map(([href, label]) => <Link key={href} href={href} aria-current={is(href)}>{label}</Link>)}
        </nav>
        <div className="top-user">
          {user?.role === "admin" && <Link className="btn small ghost" href="/admin">الإدارة</Link>}
          {user && ["merchant", "supplier", "workshop"].includes(user.role) && <Link className="btn small ghost" href="/partner">لوحة نشاطي</Link>}
          {user && (
            <Link className="icon-btn" href="/notifications" aria-label={user.unread ? `الإشعارات، ${user.unread} غير مقروء` : "الإشعارات"}>
              <Icon name="bell" />{user.unread > 0 && <span className="dot">{user.unread > 9 ? "9+" : user.unread}</span>}
            </Link>
          )}
          {user && <Link className="btn small ghost wide-only" href="/account">حسابي</Link>}
          {ready && !user && <Link className="btn small" href="/login">دخول</Link>}
        </div>
      </div>
    </header>
  );
}

export function TabBar() {
  const path = usePathname();
  const items = [["/", "الرئيسية", "home"], ["/parts", "القطع", "part"], ["/diagnose", "اكشف", "pulse"], ["/workshops", "الورش", "wrench"], ["/account", "حسابي", "user"]];
  return (
    <nav className="tabbar" aria-label="التنقل السريع">
      {items.map(([href, label, icon]) => (
        <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined} className={href === "/diagnose" ? "main" : undefined}>
          <Icon name={icon} /><span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap foot-in">
        <p>التشخيص المبدئي لا يغني عن الفحص الفني، ولا يعني أن السيارة آمنة للقيادة.</p>
        <nav aria-label="روابط إضافية">
          <Link href="/register?role=merchant">سجّل محلك أو ورشتك</Link>
          <Link href="/privacy">الخصوصية</Link>
          <Link href="/terms">الشروط</Link>
        </nav>
      </div>
    </footer>
  );
}
