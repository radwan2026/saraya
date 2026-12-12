"use client";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function Gallery({ images, title }: { images: { id: string; url: string }[]; title: string }) {
  const [i, setI] = useState(0);
  if (!images.length) return <div className="grid aspect-[4/3] place-items-center rounded-2xl bg-gradient-to-br from-brand to-emerald-deep text-gold">لا توجد صور</div>;
  const go = (d: number) => setI((x) => (x + d + images.length) % images.length);
  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl bg-mist" onKeyDown={(e) => { if (e.key === "ArrowLeft") go(1); if (e.key === "ArrowRight") go(-1); }} tabIndex={0} aria-roledescription="معرض صور" aria-label={`${title} — صورة ${i + 1} من ${images.length}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[i].url} alt={`${title} — صورة ${i + 1}`} className="aspect-[4/3] w-full object-cover" />
        {images.length > 1 && <>
          <button onClick={() => go(-1)} aria-label="الصورة السابقة" className="absolute start-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow"><ChevronRight className="h-5 w-5" /></button>
          <button onClick={() => go(1)} aria-label="الصورة التالية" className="absolute end-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow"><ChevronLeft className="h-5 w-5" /></button>
          <span className="absolute bottom-3 end-3 rounded-full bg-charcoal/70 px-2.5 py-0.5 text-xs text-white">{i + 1} / {images.length}</span>
        </>}
      </div>
      {images.length > 1 && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
          {images.map((im, k) => (
            <button key={im.id} onClick={() => setI(k)} aria-label={`عرض الصورة ${k + 1}`} aria-current={k === i} className={`shrink-0 overflow-hidden rounded-xl ring-2 ${k === i ? "ring-brand" : "ring-transparent opacity-70"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.url} alt="" className="h-16 w-20 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
