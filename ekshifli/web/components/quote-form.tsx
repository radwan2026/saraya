"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { useApp } from "./app";
import { Field, Form, Loading } from "./ui";
import { isReady, useVehicleRef, VehiclePicker } from "./vehicle";

/** طلب عرض سعر يصل إلى تجار المدينة المختصين. */
export function QuoteForm({ part, text = "", category, caseId, onDone }: { part?: { id: number; name_ar: string }; text?: string; category?: string; caseId?: string; onDone: () => void }) {
  const { user, meta, toast } = useApp();
  const [vehicle, setVehicle, loaded] = useVehicleRef();
  const [cat, setCat] = useState(category ?? "");
  if (!meta || !loaded) return <Loading />;
  return (
    <Form submit="أرسل الطلب للتجار" onSubmit={async (f) => {
      if (!caseId && !isReady(vehicle)) throw new Error("حدد الشركة والموديل وسنة الصنع");
      const r = await api("/quote-requests", { json: { part_id: part?.id, part_text: f.part_text ?? "", category: cat || null, case_id: caseId, vehicle: caseId ? {} : vehicle, note: f.note || null, city: f.city } });
      toast(r.sent_to ? `وصل طلبك إلى ${r.sent_to} ${r.sent_to > 2 && r.sent_to < 11 ? "تجار" : "تاجر"}` : "حُفظ طلبك. لا يوجد تاجر مسجل لهذه الفئة في مدينتك بعد، وسيظهر لمن ينضم لاحقاً");
      onDone();
    }}>
      {part ? <p>القطعة: <b>{part.name_ar}</b></p> : (
        <div className="grid-fields">
          <Field label="القطعة المطلوبة"><input name="part_text" required minLength={2} maxLength={200} defaultValue={text} placeholder="الاسم المتداول أو رقم القطعة" /></Field>
          <Field label="الفئة"><select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">غير محددة</option>{Object.entries(meta.categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
      )}
      {caseId ? <p className="muted">ستُستخدم بيانات السيارة من تقرير الكشف.</p> : <VehiclePicker value={vehicle} onChange={setVehicle} />}
      <Field label="المدينة"><select name="city" required defaultValue={user?.city ?? "طرابلس"}>{meta.cities.map((c) => <option key={c}>{c}</option>)}</select></Field>
      <Field label="تفاصيل تساعد التاجر (اختياري)"><textarea name="note" rows={2} maxLength={800} placeholder="مثال: أبيها أصلية، أو الجهة اليمين" /></Field>
      <p className="hint">يرى تجار مدينتك المعتمدون القطعة ونوع السيارة ورقم هيكلها إن أدخلته، دون اسمك أو رقم هاتفك.</p>
    </Form>
  );
}
