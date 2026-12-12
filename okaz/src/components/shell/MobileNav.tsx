"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Compass, Plus, MessageCircle, User } from "lucide-react";
import { cx } from "@/components/ui";

export function MobileNav({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/", label: "الرئيسية", icon: Home },
    { href: "/explore", label: "استكشف", icon: Compass },
    { href: signedIn ? "/products/new" : "/register", label: "أضف", icon: Plus, main: true },
    { href: signedIn ? "/messages" : "/login?next=/messages", label: "الرسائل", icon: MessageCircle },
    { href: signedIn ? "/dashboard" : "/login", label: "حسابي", icon: User },
  ];
  if (path.startsWith("/admin")) return null;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-mist bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="التنقل الرئيسي">
      <ul className="grid grid-cols-5">
        {items.map(({ href, label, icon: I, main }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href.split("?")[0]);
          return (
            <li key={label}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cx("flex flex-col items-center gap-0.5 py-2 text-[0.7rem] font-semibold", active ? "text-brand" : "text-charcoal/55")}>
                {main ? <span className="-mt-6 grid h-12 w-12 place-items-center rounded-2xl bg-gold text-emerald-deep shadow-lift ring-4 ring-white"><I className="h-6 w-6" /></span> : <I className="h-5 w-5" />}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
