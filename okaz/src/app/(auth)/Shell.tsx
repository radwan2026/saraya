import { BrandMark } from "@/components/Logo";
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-2 md:py-16">
      <div className="hidden flex-col justify-center rounded-3xl bg-emerald-deep p-10 text-ivory md:flex">
        <BrandMark className="h-24 w-24 rounded-2xl bg-ivory p-2" />
        <p className="mt-6 text-3xl font-bold leading-snug">ما تملكه…<br /><span className="text-gold">قد يكون ما يحتاجه غيرك.</span></p>
        <p className="mt-4 text-ivory/75">انضم لسوق المقايضة الليبي. اعرض، ابحث، وتبادل بثقة.</p>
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
