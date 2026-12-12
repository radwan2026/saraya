import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";
import { Star, Inbox } from "lucide-react";

export const cx = clsx;

type Variant = "primary" | "gold" | "outline" | "ghost" | "danger" | "subtle";
const V: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-emerald-deep shadow-sm",
  gold: "bg-gold text-emerald-deep hover:bg-gold-dark hover:text-white shadow-sm",
  outline: "border border-brand/30 text-brand hover:bg-brand-50 bg-white",
  ghost: "text-charcoal/80 hover:bg-mist",
  danger: "bg-red-600 text-white hover:bg-red-700",
  subtle: "bg-brand-50 text-brand hover:bg-brand-100",
};
const S = { sm: "h-9 px-3 text-sm", md: "h-11 px-4 text-[0.95rem]", lg: "h-12 px-6 text-base" };

export function btn(variant: Variant = "primary", size: keyof typeof S = "md", extra?: string) {
  return cx("inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap", V[variant], S[size], extra);
}

export function Button({ variant = "primary", size = "md", className, ...p }: ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof S }) {
  return <button className={btn(variant, size, className)} {...p} />;
}
export function LinkButton({ variant = "primary", size = "md", className, ...p }: ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof S }) {
  return <Link className={btn(variant, size, className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"div">) {
  return <div className={cx("rounded-2xl border border-mist bg-white shadow-card", className)} {...p} />;
}

const BADGE: Record<string, string> = {
  green: "bg-brand-50 text-brand ring-brand/15", gold: "bg-gold-light/60 text-[#7a5a12] ring-gold/30", red: "bg-red-50 text-red-700 ring-red-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200", gray: "bg-mist text-charcoal/70 ring-charcoal/10", dark: "bg-emerald-deep text-white ring-emerald-deep",
};
export function Badge({ tone = "gray", children, className }: { tone?: string; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", BADGE[tone] ?? BADGE.gray, className)}>{children}</span>;
}
export function StatusBadge({ map, status }: { map: Record<string, [string, string]>; status: string }) {
  const [label, tone] = map[status] ?? [status, "gray"];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Label({ children, htmlFor, required }: { children: ReactNode; htmlFor?: string; required?: boolean }) {
  return <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-charcoal">{children}{required && <span className="text-red-600"> *</span>}</label>;
}
const field = "w-full rounded-xl border border-charcoal/15 bg-white px-3.5 text-[0.95rem] text-charcoal placeholder:text-charcoal/40 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:bg-mist";
export const Input = ({ className, ...p }: ComponentProps<"input">) => <input className={cx(field, "h-11", className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<"textarea">) => <textarea className={cx(field, "py-2.5 min-h-[110px]", className)} {...p} />;
export const Select = ({ className, ...p }: ComponentProps<"select">) => <select className={cx(field, "h-11 pe-8", className)} {...p} />;
export function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="mt-1 text-sm text-red-600" role="alert">{msg}</p> : null;
}
export function Field({ label, name, error, hint, required, children }: { label: string; name?: string; error?: string; hint?: string; required?: boolean; children: ReactNode }) {
  return (
    <div>
      <Label htmlFor={name} required={required}>{label}</Label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-charcoal/55">{hint}</p>}
      <FieldError msg={error} />
    </div>
  );
}

export function Alert({ tone = "info", children, className }: { tone?: "info" | "error" | "success" | "warn"; children: ReactNode; className?: string }) {
  const t = { info: "bg-brand-50 text-emerald-deep border-brand/20", error: "bg-red-50 text-red-800 border-red-200", success: "bg-brand-50 text-brand border-brand/30", warn: "bg-gold-light/40 text-[#6b4e10] border-gold/40" }[tone];
  return <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-xl border px-4 py-3 text-sm", t, className)}>{children}</div>;
}

export function Empty({ title, body, action, icon }: { title: string; body?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-charcoal/15 bg-white/60 px-6 py-14 text-center">
      <div className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-brand-50 text-brand">{icon ?? <Inbox className="h-7 w-7" />}</div>
      <h3 className="text-lg font-bold text-charcoal">{title}</h3>
      {body && <p className="mt-1 max-w-md text-sm text-charcoal/60">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-xl bg-mist", className)} />;
}

export function Stars({ value, size = "h-4 w-4" }: { value: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${value} من 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cx(size, i <= Math.round(value) ? "fill-gold text-gold" : "text-charcoal/20")} />)}
    </span>
  );
}

export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover ring-2 ring-white" style={{ width: size, height: size }} />;
  }
  return <span className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand to-emerald-deep font-bold text-white ring-2 ring-white" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-emerald-deep md:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-charcoal/60">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function DemoBadge({ show }: { show: boolean }) {
  return show ? <Badge tone="gold" className="!text-[0.68rem]">تجريبي</Badge> : null;
}

export function Tabs({ items, active }: { items: { href: string; label: string; count?: number }[]; active: string }) {
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto rounded-xl bg-mist/70 p-1" aria-label="أقسام">
      {items.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined}
          className={cx("whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition", active === t.href ? "bg-white text-brand shadow-sm" : "text-charcoal/65 hover:text-charcoal")}>
          {t.label}{t.count ? <span className="ms-1.5 rounded-full bg-gold px-1.5 text-[0.7rem] text-emerald-deep">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
