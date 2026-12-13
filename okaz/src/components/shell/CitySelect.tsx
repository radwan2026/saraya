"use client";
import { MapPin, ChevronDown } from "lucide-react";
import { setCityAction } from "@/app/actions/auth";

/** City picker pill — submits immediately on change (stored in a cookie, drives "near you"). */
export function CitySelect({ cities, value, back = "/", className = "" }: { cities: { slug: string; name_ar: string }[]; value: string; back?: string; className?: string }) {
  return (
    <form action={setCityAction} className={`relative ${className}`}>
      <input type="hidden" name="back" value={back} />
      <MapPin className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden />
      <select name="city" defaultValue={value} aria-label="اختر المدينة" onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="h-11 w-full cursor-pointer appearance-none rounded-full border border-mist bg-white pe-9 ps-9 text-sm font-semibold text-charcoal shadow-sm hover:border-brand/40 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20">
        <option value="">كل ليبيا</option>
        {cities.map((c) => <option key={c.slug} value={c.slug}>{c.name_ar}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal/50" aria-hidden />
      <noscript><button className="sr-only">تطبيق</button></noscript>
    </form>
  );
}
