import { Logo } from "@/components/Logo";
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:py-16">
      <div className="relative hidden flex-col overflow-hidden rounded-3xl bg-white shadow-card ring-1 ring-gold/25 md:flex">
        <div className="flex flex-1 flex-col items-center justify-center px-8 pb-6 pt-10 text-center">
          <Logo tagline className="h-auto w-full max-w-sm" />
          <p className="mt-6 text-charcoal/70">انضم لسوق المقايضة الليبي. اعرض، ابحث، وتبادل بثقة.</p>
        </div>
        <div className="relative h-48">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/hero-tripoli.webp" alt="" aria-hidden className="h-full w-full object-cover object-[60%_50%]" />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-white via-transparent to-emerald-deep/60" />
        </div>
      </div>
      <div className="rounded-3xl bg-white p-6 shadow-card md:p-8">
        <h1 className="text-2xl font-bold text-emerald-deep">{title}</h1>
        {subtitle && <p className="mt-1 text-charcoal/60">{subtitle}</p>}
        <div className="mt-6">{children}</div>
        {footer && <div className="mt-6 border-t border-mist pt-5 text-center text-sm">{footer}</div>}
      </div>
    </div>
  );
}
