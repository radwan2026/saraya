"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useApp } from "@/components/app";
import { Demo, Empty, ErrorBox, Field, Loading, Stars } from "@/components/ui";
import { useApi } from "@/lib/api";
import { tel } from "@/lib/format";

function List() {
  const { meta } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const kind = params.get("kind") === "merchant" ? "merchant" : "workshop";
  const caseId = params.get("case");
  const [q, setQ] = useState(params.get("q") ?? "");
  const query = new URLSearchParams(params);
  query.delete("case");
  query.set("kind", kind);
  const { data, error, reload } = useApi<any[]>(`/businesses?${query}`);
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); if (k === "kind") n.delete("specialty"); router.replace(`${path}?${n}`, { scroll: false }); };
  const names = (kind === "workshop" ? meta?.specialties : meta?.categories) ?? {};
  return (
    <div className="wrap page stack">
      <h1>{kind === "workshop" ? "ورش وفنيون" : "تجار قطع الغيار"}</h1>
      {caseId && <p className="note plain">اختر ورشة، وسنرفق تقرير الكشف مع طلب الموعد إذا وافقت.</p>}
      <form className="grid-fields" onSubmit={(e) => { e.preventDefault(); set("q", q); }}>
        <Field label="الدليل"><select value={kind} onChange={(e) => set("kind", e.target.value)}><option value="workshop">الورش</option><option value="merchant">تجار القطع</option></select></Field>
        <Field label="المدينة"><select value={params.get("city") ?? ""} onChange={(e) => set("city", e.target.value)}><option value="">كل المدن</option>{meta?.cities.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="التخصص"><select value={params.get("specialty") ?? ""} onChange={(e) => set("specialty", e.target.value)}><option value="">كل التخصصات</option>{Object.entries(names).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="الاسم أو المنطقة"><input value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== (params.get("q") ?? "") && set("q", q)} /></Field>
      </form>
      {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? (
        <Empty title="لا توجد نتائج"><p>جرّب مدينة أو تخصصاً آخر. نعرض الأنشطة المعتمدة فقط.</p>{params.get("specialty") && <button className="btn small" onClick={() => set("specialty", "")}>اعرض كل التخصصات</button>}</Empty>
      ) : (
        <ul className="list">{data.map((b) => (
          <li key={b.id}>
            <div className="row apart"><div className="row"><h3><Link href={`/business/${b.id}${caseId ? `?case=${caseId}` : ""}`}>{b.name}</Link></h3><Demo on={b.is_demo} /></div><Stars rating={b.rating} /></div>
            <p className="muted">{[b.city, b.area, b.hours].filter(Boolean).join("، ")}</p>
            {b.specialties.length > 0 && <p>{b.specialties.map((s: string) => (names as any)[s] ?? s).join("، ")}</p>}
            <div className="row"><Link className="btn small" href={`/business/${b.id}${caseId ? `?case=${caseId}` : ""}`}>{kind === "workshop" ? "احجز موعداً" : "افتح المحل"}</Link><a className="btn small ghost" href={tel(b.phone)}>اتصل</a></div>
          </li>))}</ul>
      )}
    </div>
  );
}
export default function Page() { return <Suspense><List /></Suspense>; }
