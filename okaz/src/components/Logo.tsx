/**
 * عكاظ brand mark — vector rebuild of the supplied logo (green clockwise arrow,
 * gold counter-arrow, handshake). To use the original raster artwork instead,
 * place it at /public/brand/okaz-logo.png and set NEXT_PUBLIC_LOGO_SRC=/brand/okaz-logo.png.
 */
export function BrandMark({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="okz-green" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0C8A5C" /><stop offset="1" stopColor="#064B35" />
        </linearGradient>
        <linearGradient id="okz-gold" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#E8C885" /><stop offset=".6" stopColor="#D9B36C" /><stop offset="1" stopColor="#B48E45" />
        </linearGradient>
      </defs>
      {/* green arc sweeping clockwise over the top, arrowhead at right */}
      <path d="M14 70 A46 46 0 0 1 92 24" fill="none" stroke="url(#okz-green)" strokeWidth="11" strokeLinecap="round" />
      <path d="M84 8 L108 30 L78 40 Z" fill="#08764F" />
      {/* gold arc returning underneath, arrowhead at left */}
      <path d="M106 52 A46 46 0 0 1 30 98" fill="none" stroke="url(#okz-gold)" strokeWidth="11" strokeLinecap="round" />
      <path d="M38 114 L12 94 L42 82 Z" fill="#D9B36C" />
      {/* handshake */}
      <g strokeLinejoin="round" strokeLinecap="round">
        <path d="M30 52 l14 -8 c4 -2 8 -2 11 0 l7 4 -6 6 c-3 3 -7 3 -10 1 l-3 -2 -9 8 z" fill="#08764F" />
        <path d="M88 50 l-12 -7 c-4 -2 -9 -2 -12 1 l-14 12 c-2 2 -2 5 0 7 2 2 5 2 7 0 l8 -6 10 9 c2 2 5 2 7 0 l6 -6 z" fill="url(#okz-gold)" />
        <path d="M44 64 l4 4 M50 70 l4 4 M56 75 l4 3" stroke="#F7F4EA" strokeWidth="3" fill="none" />
        <path d="M40 60 c-2 2 -2 5 0 7 l14 13 c3 3 7 3 10 0 l12 -11" fill="none" stroke="#064B35" strokeWidth="5" />
      </g>
    </svg>
  );
}

export function Logo({ compact = false, tagline = false }: { compact?: boolean; tagline?: boolean }) {
  const src = process.env.NEXT_PUBLIC_LOGO_SRC;
  if (src && !compact) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="عكاظ OKAZ" className="h-11 w-auto" />;
  }
  return (
    <span className="inline-flex items-center gap-2.5" aria-label="عكاظ OKAZ">
      <BrandMark className={compact ? "h-9 w-9" : "h-11 w-11"} />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-[1.6rem] font-bold tracking-tight text-emerald-deep">عكاظ</span>
          <span className="mt-1 flex items-center gap-1.5">
            <span className="h-px w-3 bg-gold" />
            <span className="text-[0.62rem] font-bold tracking-[0.35em] text-brand" dir="ltr">OKAZ</span>
            <span className="h-px w-3 bg-gold" />
          </span>
        </span>
      )}
      {tagline && <span className="sr-only">ما تملكه… قد يكون ما يحتاجه غيرك</span>}
    </span>
  );
}
