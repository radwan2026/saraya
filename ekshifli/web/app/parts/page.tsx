"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/app";
import { Badge, Demo, Empty, ErrorBox, Field, Loading } from "@/components/ui";
import { isReady, refQuery, useVehicleRef, VehiclePicker } from "@/components/vehicle";
import { useApi } from "@/lib/api";
import { CONDITIONS, FIT, money } from "@/lib/format";

const VEHICLE_KEYS = ["vehicle_id", "model_id", "year", "engine"];

function Parts() {
  const { meta } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [saved, setSaved, loaded] = useVehicleRef();
  const [picking, setPicking] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  useEffect(() => setQ(params.get("q") ?? ""), [params]);
  const { data, error, loading, reload } = useApi(`/parts?${params}`);

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    router.replace(`${path}?${next}`, { scroll: false });
  };
  const applyVehicle = (on: boolean) => {
    const v = Object.fromEntries(VEHICLE_KEYS.map((k) => [k, ""]));
    set(on ? { ...v, ...Object.fromEntries(new URLSearchParams(refQuery(saved))) } : { ...v, only_confirmed: "" });
    setPicking(false);
  };
  const detail = (id: number) => {
    const keep = new URLSearchParams();
    [...VEHICLE_KEYS, "city", "condition"].forEach((k) => params.get(k) && keep.set(k, params.get(k)!));
    return `/parts/${id}?${keep}`;
  };

  return (
    <div className="wrap page stack">
      <h1>{params.get("part_type") && meta ? meta.part_types[params.get("part_type")!]?.name : "قطع الغيار"}</h1>
      <form className="search" onSubmit={(e) => { e.preventDefault(); set({ q }); }}>
        <input aria-label="بحث عن قطعة" value={q} onChange={(e) => setQ(e.target.value)} placeholder="اسم القطعة أو رقمها" />
        <button className="btn">ابحث</button>
      </form>
      <div className="market">
        <aside className="stack">
          <button className="btn small ghost" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}>{showFilters ? "أخفِ التصفية" : "السيارة والتصفية"}</button>
          <div className="filters" hidden={!showFilters}>
            <div className="panel mist">
              <h2 className="label">السيارة</h2>
              {data?.vehicle ? <><p>{data.vehicle.label}</p><div className="row"><button className="link" onClick={() => setPicking(true)}>غيّرها</button><button className="link" onClick={() => applyVehicle(false)}>كل السيارات</button></div></>
                : <button className="btn small ghost" onClick={() => setPicking(!picking)}>حدد سيارتك</button>}
              {picking && loaded && <><VehiclePicker value={saved} onChange={setSaved} vin={false} /><button className="btn small" disabled={!isReady(saved)} onClick={() => applyVehicle(true)}>اعرض المناسب لها</button></>}
              {data?.vehicle && <label className="check"><input type="checkbox" checked={params.get("only_confirmed") === "true"} onChange={(e) => set({ only_confirmed: e.target.checked ? "true" : "" })} /><span>الموثق توافقها فقط</span></label>}
            </div>
            <Field label="الفئة"><select value={params.get("category") ?? ""} onChange={(e) => set({ category: e.target.value, part_type: "" })}><option value="">كل الفئات</option>{Object.entries(meta?.categories ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="المدينة"><select value={params.get("city") ?? ""} onChange={(e) => set({ city: e.target.value })}><option value="">كل المدن</option>{meta?.cities.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="حالة القطعة"><select value={params.get("condition") ?? ""} onChange={(e) => set({ condition: e.target.value })}><option value="">الكل</option>{Object.entries(CONDITIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="أعلى سعر (د.ل)"><input key={params.get("price_max")} type="number" min={1} inputMode="numeric" defaultValue={params.get("price_max") ?? ""} onBlur={(e) => e.target.value !== (params.get("price_max") ?? "") && set({ price_max: e.target.value })} /></Field>
            <label className="check"><input type="checkbox" checked={params.get("available") === "true"} onChange={(e) => set({ available: e.target.checked ? "true" : "" })} /><span>التي لها عروض فقط</span></label>
          </div>
        </aside>
        <section className="stack" aria-live="polite" style={{ opacity: loading && data ? 0.6 : 1 }}>
          {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : !data.items.length ? (
            <Empty title="غير متوفر حالياً">
              <p>ما لقيناش قطعة مطابقة. اطلب عرض سعر، ونوصل طلبك لتجار مدينتك.</p>
              <Link className="btn" href={`/requests?tab=quotes&new=${encodeURIComponent(q || (meta?.part_types[params.get("part_type") ?? ""]?.name ?? ""))}`}>اطلب عرض سعر</Link>
            </Empty>
          ) : (
            <>
              <p className="muted">{data.total} نتيجة{data.vehicle ? ` لسيارة ${data.vehicle.label}` : ""}</p>
              <ul className="list">
                {data.items.map((p: any) => (
                  <li key={p.id} className="part-row">
                    <h3><Link href={detail(p.id)}>{p.name_ar}</Link></h3>
                    <span className="price">{p.offers ? <><small className="muted">من </small>{money(p.price_min)}</> : ""}</span>
                    <p className="muted small-text">{[p.manufacturer, p.name_en].filter(Boolean).join("، ")} {p.oem_number && <code>{p.oem_number}</code>}</p>
                    <span className="muted small-text">{p.offers ? `العروض: ${p.offers}` : "غير متوفر حالياً"}</span>
                    <div className="row">{p.fit && <Badge kind={FIT[p.fit][1]}>{FIT[p.fit][0]}</Badge>}<Demo on={p.is_demo} /></div>
                  </li>
                ))}
              </ul>
              {data.pages > 1 && (
                <div className="row apart">
                  <button className="btn small ghost" disabled={data.page <= 1} onClick={() => { set({ page: String(data.page - 1) }); window.scrollTo(0, 0); }}>السابق</button>
                  <span>صفحة {data.page} من {data.pages}</span>
                  <button className="btn small ghost" disabled={data.page >= data.pages} onClick={() => { set({ page: String(data.page + 1) }); window.scrollTo(0, 0); }}>التالي</button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
export default function Page() { return <Suspense><Parts /></Suspense>; }
