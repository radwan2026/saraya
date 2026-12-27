"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useApp } from "@/components/app";
import { Demo, Empty, ErrorBox, Field, Form, Loading, LoginPrompt, ReportButton, Stars } from "@/components/ui";
import { isReady, useVehicleRef, VehiclePicker } from "@/components/vehicle";
import { api, useApi } from "@/lib/api";
import { ago, CONDITIONS, date, mapUrl, money, tel, whatsapp } from "@/lib/format";

function BusinessPage() {
  const { id } = useParams<{ id: string }>();
  const { user, meta } = useApp();
  const caseId = useSearchParams().get("case");
  const { data: b, error, reload } = useApi(`/businesses/${id}`);
  if (error) return <div className="wrap page"><ErrorBox error={error} retry={reload} /></div>;
  if (!b || !meta) return <div className="wrap page"><Loading /></div>;
  const names = (b.kind === "workshop" ? meta.specialties : meta.categories) as Record<string, string>;
  return (
    <div className="wrap page split">
      <div className="stack">
        <div className="row"><h1>{b.name}</h1><Demo on={b.is_demo} /></div>
        <Stars rating={b.rating} />
        {b.description && <p className="pre">{b.description}</p>}
        <dl className="facts">
          <dt>العنوان</dt><dd>{[b.city, b.area, b.address].filter(Boolean).join("، ")}</dd>
          {b.hours && <><dt>الدوام</dt><dd>{b.hours}</dd></>}
          {b.specialties.length > 0 && <><dt>التخصص</dt><dd>{b.specialties.map((s: string) => names[s] ?? s).join("، ")}</dd></>}
          {b.return_policy && <><dt>الإرجاع والضمان</dt><dd className="pre">{b.return_policy}</dd></>}
        </dl>
        <div className="row"><a className="btn small" href={tel(b.phone)}>اتصل</a>{b.whatsapp && <a className="btn small ghost" href={whatsapp(b.whatsapp)} target="_blank" rel="noreferrer">واتساب</a>}<a className="btn small ghost" href={mapUrl(b)} target="_blank" rel="noreferrer">الموقع على الخريطة</a></div>
        <div><ReportButton type="business" id={b.id} kinds={["behavior", "misleading_price", "unavailable", "safety", "other"]} /></div>
      </div>
      <div className="stack big">
        {b.kind === "workshop" && <section className="panel"><h2>احجز موعد فحص</h2>{user ? <Booking shop={b} caseId={caseId} /> : <LoginPrompt text="لإرسال طلب الموعد" />}</section>}
        {b.offers && (
          <section className="stack"><h2>عروض المحل</h2>
            {!b.offers.length ? <Empty title="لا توجد عروض منشورة"><p>اتصل بالمحل، أو أرسل طلب عرض سعر.</p></Empty> : (
              <div className="table-wrap stackable"><table><thead><tr><th>القطعة</th><th>الحالة</th><th>السعر</th><th>آخر تأكيد</th></tr></thead>
                <tbody>{b.offers.map((o: any) => <tr key={o.id}><td data-label="القطعة"><Link href={`/parts/${o.part_id}`}>{o.part_name}</Link></td><td data-label="الحالة">{CONDITIONS[o.condition]}</td><td data-label="السعر"><span className="price">{money(o.price)}</span></td><td data-label="آخر تأكيد">{ago(o.confirmed_at)}</td></tr>)}</tbody></table></div>)}
          </section>
        )}
        <section className="stack"><h2>تقييمات العملاء</h2>
          {!b.reviews.length ? <p className="muted">لا توجد تقييمات. التقييم متاح فقط بعد طلب أو حجز مكتمل.</p> : (
            <ul className="list">{b.reviews.map((r: any) => <li key={r.id}><div className="row apart"><b>{r.name}</b><span className="muted">{date(r.created_at)}</span></div><p>{r.rating} من 5</p>{r.comment && <p className="pre">{r.comment}</p>}</li>)}</ul>)}
        </section>
      </div>
    </div>
  );
}

function Booking({ shop, caseId }: { shop: any; caseId: string | null }) {
  const router = useRouter();
  const [vehicle, setVehicle, loaded] = useVehicleRef();
  const { data: c, error } = useApi(caseId ? `/cases/${caseId}` : null);
  if (!loaded || (caseId && !c && !error)) return <Loading />;
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  return (
    <Form submit="أرسل طلب الموعد" onSubmit={async (f) => {
      if (!c && !isReady(vehicle)) throw new Error("حدد الشركة والموديل وسنة الصنع");
      await api("/bookings", { json: { business_id: shop.id, case_id: c?.id, share_case: f.share === "on", vehicle: c ? null : vehicle, complaint: f.complaint, preferred_at: new Date(f.at).toISOString() } });
      router.push("/requests?tab=bookings");
    }}>
      {c ? <p>السيارة: <b>{c.vehicle.label}</b></p> : <VehiclePicker value={vehicle} onChange={setVehicle} vin={false} />}
      <Field label="الموعد المناسب لك"><input name="at" type="datetime-local" required min={local(new Date())} max={local(new Date(Date.now() + 59 * 864e5))} /></Field>
      <Field label="الشكوى"><textarea name="complaint" required minLength={3} maxLength={1000} rows={3} defaultValue={c?.description ?? ""} /></Field>
      {c && <label className="check"><input type="checkbox" name="share" defaultChecked={false} /><span>أوافق على مشاركة تقرير الكشف وصوره وتسجيله مع هذه الورشة. يمكنني إلغاء المشاركة من صفحة طلباتي.</span></label>}
      <p className="hint">يصل للورشة اسمك ورقم هاتفك، ثم تؤكد الموعد أو تعتذر.</p>
    </Form>
  );
}
export default function Page() { return <Suspense><BusinessPage /></Suspense>; }
