"use client";
import { useRouter } from "next/navigation";
import { ArrowUpDown, ChevronDown } from "lucide-react";

const LABELS = { newest: "الأحدث", featured: "المميزة أولاً", value_asc: "الأقل قيمة", value_desc: "الأعلى قيمة" } as const;
type Sort = keyof typeof LABELS;

/** Sort dropdown; navigates to a pre-built URL so the server page keeps all other filters. */
export function SortSelect({ value, hrefs }: { value: string; hrefs: Record<Sort, string> }) {
  const router = useRouter();
  return (
    <label className="relative flex h-11 items-center rounded-full bg-white ring-1 ring-mist">
      <ArrowUpDown className="pointer-events-none absolute start-3 h-4 w-4 text-brand" aria-hidden />
      <span className="pointer-events-none ps-9 text-sm text-charcoal/60">ترتيب حسب:</span>
      <select aria-label="ترتيب النتائج" defaultValue={value} onChange={(e) => router.push(hrefs[e.target.value as Sort])}
        className="h-full cursor-pointer appearance-none rounded-full bg-transparent pe-9 ps-1.5 text-sm font-bold text-charcoal focus:outline-none">
        {(Object.keys(LABELS) as Sort[]).map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute end-3 h-4 w-4 text-charcoal/50" aria-hidden />
    </label>
  );
}
