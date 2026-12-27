"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { Field, Form } from "./ui";
import { isReady, VehicleFields, type Vehicle, type VehicleRef } from "./vehicle";

export function VehicleForm({ initial, onSaved }: { initial?: Vehicle; onSaved: () => void }) {
  const [ref, setRef] = useState<VehicleRef>(initial ? { model_id: initial.model_id, year: initial.year, engine: initial.engine ?? "", vin: initial.vin ?? "" } : {});
  return (
    <Form submit="احفظ السيارة" onSubmit={async (f) => {
      if (!isReady(ref)) throw new Error("حدد الشركة والموديل وسنة الصنع");
      const json = { model_id: ref.model_id, year: ref.year, engine: ref.engine, vin: ref.vin, nickname: f.nickname, trim: f.trim, mileage: f.mileage ? +f.mileage : null };
      await api(initial ? `/vehicles/${initial.id}` : "/vehicles", { method: initial ? "PUT" : "POST", json });
      onSaved();
    }}>
      <VehicleFields value={ref} onChange={setRef} />
      <div className="grid-fields">
        <Field label="الفئة (اختياري)"><input name="trim" maxLength={40} defaultValue={initial?.trim ?? ""} /></Field>
        <Field label="قراءة العداد (كم)"><input name="mileage" type="number" min={0} max={2000000} inputMode="numeric" defaultValue={initial?.mileage ?? ""} /></Field>
        <Field label="اسم للتمييز (اختياري)"><input name="nickname" maxLength={40} placeholder="مثال: سيارة الدوام" defaultValue={initial?.nickname ?? ""} /></Field>
      </div>
    </Form>
  );
}
