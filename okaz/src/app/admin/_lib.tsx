import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireUser } from "@/server/web";
import type { Actor } from "@/server/auth/actor";
import { cx } from "@/components/ui";

/** Page-level guard: staff without the permission get a 404 (never reveal admin routes). */
export async function requireStaffPerm(perm?: string): Promise<Actor> {
  const a = await requireUser();
  if (!a.isStaff || (perm && !a.permissions.includes(perm))) notFound();
  return a;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-2xl bg-white shadow-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-ivory text-charcoal/60"><tr>{head.map((h) => <th key={h} className="p-3 text-start font-semibold">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <p className="p-8 text-center text-charcoal/50">لا توجد بيانات</p>}
    </div>
  );
}
export const Td = ({ children, className, dir }: { children?: ReactNode; className?: string; dir?: string }) => <td dir={dir} className={cx("border-t border-mist p-3 align-top", className)}>{children}</td>;

export function Filters({ children }: { children: ReactNode }) {
  return <form className="mb-4 flex flex-wrap items-end gap-2" role="search">{children}<button className="h-11 rounded-xl bg-brand px-4 font-semibold text-white">تصفية</button></form>;
}

export function Pager({ page, total, per = 50, base }: { page: number; total: number; per?: number; base: string }) {
  const pages = Math.ceil(total / per);
  if (pages <= 1) return null;
  const href = (p: number) => `${base}${base.includes("?") ? "&" : "?"}page=${p}`;
  return (
    <nav className="mt-4 flex items-center justify-center gap-2 text-sm" aria-label="الصفحات">
      {page > 1 && <a className="rounded-lg bg-white px-3 py-1.5 shadow-card" href={href(page - 1)}>السابق</a>}
      <span>صفحة {page} من {pages}</span>
      {page < pages && <a className="rounded-lg bg-white px-3 py-1.5 shadow-card" href={href(page + 1)}>التالي</a>}
    </nav>
  );
}

export const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) if (v) p.set(k, v); const s = p.toString(); return s ? `?${s}` : "";
};
