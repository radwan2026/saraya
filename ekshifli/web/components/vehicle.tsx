"use client";
import { useEffect, useState } from "react";
import { api, useApi } from "@/lib/api";
import { useApp } from "./app";
import { ErrorBox, Field, Loading } from "./ui";

export type Vehicle = { id: number; model_id: number; make_id: number; label: string; make: string; model: string; year: number; engine: string | null; trim: string | null; vin: string | null; mileage: number | null; nickname: string | null };
export type VehicleRef = { vehicle_id?: number; model_id?: number; year?: number; engine?: string; vin?: string };
type Make = { id: number; name_ar: string; name_en: string; models: { id: number; name_ar: string; name_en: string }[] };

const KEY = "ek_vehicle";
export const isReady = (r: VehicleRef) => !!(r.vehicle_id || (r.model_id && r.year));
export const refQuery = (r: VehicleRef | null) => {
  if (!r || !isReady(r)) return "";
  const q = new URLSearchParams();
  Object.entries(r.vehicle_id ? { vehicle_id: r.vehicle_id } : { model_id: r.model_id, year: r.year, engine: r.engine }).forEach(([k, v]) => v && q.set(k, String(v)));
  return q.toString();
};

/** السيارة المختارة تُحفظ في الجهاز وتُستخدم في الكشف والسوق معاً. */
export function useVehicleRef() {
  const [ref, set] = useState<VehicleRef>({});
  const [loaded, setLoaded] = useState(false);
  const { user, ready } = useApp();
  useEffect(() => {
    if (!ready) return;
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      if (!saved.vehicle_id || user) set(saved);
    } catch { /* تخزين غير متاح */ }
    setLoaded(true);
  }, [ready, user]);
  const update = (r: VehicleRef) => {
    set(r);
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* تخزين غير متاح */ }
  };
  return [ref, update, loaded] as const;
}

export function VehicleFields({ value, onChange, vin = true }: { value: VehicleRef; onChange: (r: VehicleRef) => void; vin?: boolean }) {
  const { data: makes, error, reload } = useApi<Make[]>("/catalog/makes");
  const [makeId, setMakeId] = useState<number>();
  const [vinNote, setVinNote] = useState("");
  const own = makes?.find((m) => m.models.some((x) => x.id === value.model_id));
  const make = makes?.find((m) => m.id === (makeId ?? own?.id));
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!makes) return <Loading />;
  const year = new Date().getFullYear() + 1;

  async function checkVin(v: string) {
    if (v.replace(/[\s-]/g, "").length < 17) return setVinNote("");
    const r = await api(`/catalog/vin/${encodeURIComponent(v)}`).catch(() => null);
    if (!r?.valid) return setVinNote(r?.message ?? "");
    const found = makes!.find((m) => m.name_en === r.make);
    if (found && !make) setMakeId(found.id);
    setVinNote([found && `الشركة: ${found.name_ar}`, r.years.length && `السنة المحتملة: ${r.years.join(" أو ")}`, r.message].filter(Boolean).join(". "));
  }

  return (
    <div className="grid-fields">
      <Field label="الشركة">
        <select value={make?.id ?? ""} required onChange={(e) => { setMakeId(+e.target.value); onChange({ ...value, vehicle_id: undefined, model_id: undefined }); }}>
          <option value="" disabled>اختر الشركة</option>
          {makes.map((m) => <option key={m.id} value={m.id}>{m.name_ar}</option>)}
        </select>
      </Field>
      <Field label="الموديل">
        <select value={value.model_id ?? ""} required disabled={!make} onChange={(e) => onChange({ ...value, vehicle_id: undefined, model_id: +e.target.value })}>
          <option value="" disabled>اختر الموديل</option>
          {make?.models.map((m) => <option key={m.id} value={m.id}>{m.name_ar}</option>)}
        </select>
      </Field>
      <Field label="سنة الصنع">
        <select value={value.year ?? ""} required onChange={(e) => onChange({ ...value, vehicle_id: undefined, year: +e.target.value })}>
          <option value="" disabled>اختر السنة</option>
          {Array.from({ length: year - 1985 }, (_, i) => year - i).map((y) => <option key={y}>{y}</option>)}
        </select>
      </Field>
      <Field label="سعة المحرك (إن عرفتها)">
        <input list="engines" value={value.engine ?? ""} maxLength={30} placeholder="مثال: 1.6" onChange={(e) => onChange({ ...value, vehicle_id: undefined, engine: e.target.value })} />
        <datalist id="engines">{["1.0", "1.2", "1.4", "1.5", "1.6", "1.8", "2.0", "2.4", "2.5", "2.7", "3.0", "3.5", "4.0"].map((x) => <option key={x} value={x} />)}</datalist>
      </Field>
      {vin && (
        <Field label="رقم الهيكل (اختياري)" hint={vinNote || "يساعد على تأكيد توافق القطع. تجده في كتيب السيارة أو أسفل الزجاج الأمامي."}>
          <input dir="ltr" value={value.vin ?? ""} maxLength={20} onChange={(e) => { onChange({ ...value, vehicle_id: undefined, vin: e.target.value.toUpperCase() }); checkVin(e.target.value); }} />
        </Field>
      )}
    </div>
  );
}

export function VehiclePicker({ value, onChange, vin }: { value: VehicleRef; onChange: (r: VehicleRef) => void; vin?: boolean }) {
  const { user } = useApp();
  const { data: saved } = useApi<Vehicle[]>(user ? "/vehicles" : null);
  const [other, setOther] = useState(false);
  useEffect(() => {
    if (!saved) return;
    if (value.vehicle_id && !saved.some((v) => v.id === value.vehicle_id)) onChange({});
    else if (saved.length && !isReady(value)) onChange({ vehicle_id: saved[0].id });
  }, [saved]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!saved?.length) return <VehicleFields value={value} onChange={onChange} vin={vin} />;
  const manual = other || !value.vehicle_id;
  return (
    <div className="stack">
      <div className="choices">
        {saved.map((v) => (
          <button type="button" key={v.id} aria-pressed={!manual && value.vehicle_id === v.id} onClick={() => { setOther(false); onChange({ vehicle_id: v.id }); }}>{v.nickname ? `${v.nickname}: ${v.label}` : v.label}</button>
        ))}
        <button type="button" aria-pressed={manual} onClick={() => { setOther(true); onChange({}); }}>سيارة أخرى</button>
      </div>
      {manual && <VehicleFields value={value} onChange={(r) => { setOther(true); onChange(r); }} vin={vin} />}
    </div>
  );
}
