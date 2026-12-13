/* eslint-disable @next/next/no-img-element */
/**
 * عكاظ brand assets — cut from the client's official logo artwork (public/brand, see scripts/extract-brand.cjs).
 * Variants: full logo (mark + wordmark), mark only, logo with tagline, and a light wordmark for dark backgrounds.
 */
export function BrandMark({ className = "h-10 w-10" }: { className?: string }) {
  return <img src="/brand/okaz-mark.webp" alt="" aria-hidden="true" className={`object-contain ${className}`} />;
}

export function Logo({ className = "h-12 w-auto", tagline = false }: { className?: string; tagline?: boolean }) {
  return tagline
    ? <img src="/brand/okaz-logo-tagline.webp" alt="عكاظ OKAZ — ما تملكه… قد يكون ما يحتاجه غيرك." className={`object-contain ${className}`} />
    : <img src="/brand/okaz-logo.webp" alt="عكاظ OKAZ" width={760} height={244} className={`object-contain ${className}`} />;
}

/** For dark (green) surfaces: the mark on a light disc + ivory wordmark. */
export function LogoLight() {
  return (
    <span className="inline-flex items-center gap-3" aria-label="عكاظ OKAZ">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-ivory p-1.5 shadow-lift"><BrandMark className="h-full w-full" /></span>
      <span className="flex flex-col leading-none">
        <span className="text-3xl font-bold text-ivory">عكاظ</span>
        <span className="mt-1.5 flex items-center gap-1.5"><i className="h-px w-4 bg-gold" /><span className="text-[0.7rem] font-bold tracking-[0.4em] text-gold" dir="ltr">OKAZ</span><i className="h-px w-4 bg-gold" /></span>
      </span>
    </span>
  );
}
