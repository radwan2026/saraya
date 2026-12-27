"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useRequireUser } from "@/components/app";
import { Action, Badge, Empty, ErrorBox, Field, Form, Loading, Modal } from "@/components/ui";
import { VehicleForm } from "@/components/vehicle-form";
import { api, useApi } from "@/lib/api";
import { date, money } from "@/lib/format";

export default function VehiclePage() {
  const user = useRequireUser();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: v, error, reload } = useApi(user ? `/vehicles/${id}` : null);
  const [modal, setModal] = useState("");
  if (error) return <div className="narrow page"><ErrorBox error={error} retry={reload} /></div>;
  if (!v) return <div className="narrow page"><Loading /></div>;
  const km = (n: number) => `${n.toLocaleString("en-US")} كم`;
  return (
    <div className="narrow page stack big">
      <div className="stack">
        <h1>{v.nickname ?? v.label}</h1>
        <dl className="facts">
          <dt>السيارة</dt><dd>{v.label}</dd>
          {v.vin && <><dt>رقم الهيكل</dt><dd><code>{v.vin}</code></dd></>}
          {v.mileage != null && <><dt>العداد</dt><dd>{km(v.mileage)}</dd></>}
          <dt>مصاريف الصيانة المسجلة</dt><dd>{money(v.total_cost)}</dd>
        </dl>
        <div className="row"><Link className="btn small" href="/diagnose">اكشف عليها</Link><Link className="btn small ghost" href={`/parts?vehicle_id=${v.id}`}>قطعها المتوافقة</Link><button className="btn small ghost" onClick={() => setModal("edit")}>عدّل البيانات</button>
          <Action className="btn small danger" confirm="حذف السيارة وسجل صيانتها نهائياً؟" run={async () => { await api(`/vehicles/${v.id}`, { method: "DELETE" }); router.replace("/garage"); }}>احذف السيارة</Action></div>
      </div>
      <section className="stack">
        <div className="row apart"><h2>سجل الصيانة</h2><button className="btn small" onClick={() => setModal("record")}>أضف صيانة</button></div>
        {!v.records.length ? <Empty title="لا توجد صيانة مسجلة"><p>سجّل تغيير الزيت أو القطع مع الموعد القادم، ونذكرك به.</p></Empty> : (
          <ul className="list">{v.records.map((r: any) => (
            <li key={r.id}>
              <div className="row apart"><h3>{r.title}</h3>{r.cost != null && <span className="price">{money(r.cost)}</span>}</div>
              <p className="muted">{date(r.done_on)}{r.mileage ? `، على ${km(r.mileage)}` : ""}</p>
              {r.notes && <p className="pre">{r.notes}</p>}
              {(r.next_due_on || r.next_due_mileage) && <p>الموعد القادم: {[r.next_due_on && date(r.next_due_on), r.next_due_mileage && km(r.next_due_mileage)].filter(Boolean).join(" أو ")} {r.due && <Badge kind="warn">حان الموعد</Badge>}</p>}
              <div><Action className="link" confirm="حذف هذا السجل؟" run={async () => { await api(`/vehicles/${v.id}/records/${r.id}`, { method: "DELETE" }); reload(); }}>حذف</Action></div>
            </li>))}</ul>
        )}
      </section>
      <Modal title="تعديل السيارة" open={modal === "edit"} onClose={() => setModal("")}><VehicleForm initial={v} onSaved={() => { setModal(""); reload(); }} /></Modal>
      <Modal title="إضافة صيانة" open={modal === "record"} onClose={() => setModal("")}>
        <Form submit="احفظ الصيانة" onSubmit={async (f) => {
          await api(`/vehicles/${v.id}/records`, { json: Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x === "" ? null : x])) });
          setModal(""); reload();
        }}>
          <Field label="شن صار؟"><input name="title" required minLength={2} maxLength={120} placeholder="تغيير زيت وفلتر" /></Field>
          <div className="grid-fields">
            <Field label="التاريخ"><input name="done_on" type="date" required defaultValue={new Date().toLocaleDateString("en-CA")} /></Field>
            <Field label="العداد (كم)"><input name="mileage" type="number" min={0} /></Field>
            <Field label="التكلفة (د.ل)"><input name="cost" type="number" min={0} step="0.01" /></Field>
            <Field label="الموعد القادم"><input name="next_due_on" type="date" /></Field>
            <Field label="أو عند عداد (كم)"><input name="next_due_mileage" type="number" min={0} /></Field>
          </div>
          <Field label="ملاحظات"><textarea name="notes" rows={2} maxLength={1000} /></Field>
        </Form>
      </Modal>
    </div>
  );
}
