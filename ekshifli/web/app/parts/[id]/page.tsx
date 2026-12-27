"use client";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useApp } from "@/components/app";
import { Badge, Demo, Empty, ErrorBox, Field, Form, Loading, LoginPrompt, Modal, ReportButton, Stars } from "@/components/ui";
import { QuoteForm } from "@/components/quote-form";
import { useVehicleRef, VehiclePicker, isReady, refQuery } from "@/components/vehicle";
import { api, useApi } from "@/lib/api";
import { ago, CONDITIONS, date, FIT, mapUrl, money, tel, whatsapp } from "@/lib/format";

const SOURCE: Record<string, string> = { manual: "أدخله التاجر", file: "ملف مخزون التاجر", api: "نظام التاجر", quote: "عرض خاص" };

function PartPage() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const { user, meta } = useApp();
  const { data: p, error, reload } = useApi(`/parts/${id}?${params}`);
  const [order, setOrder] = useState<any>(null);
  const [quote, setQuote] = useState(false);
  const [picking, setPicking] = useState(false);
  const [ref, setRef] = useVehicleRef();
  if (error) return <div className="wrap page"><ErrorBox error={error} retry={reload} /></div>;
  if (!p) return <div className="wrap page"><Loading /></div>;
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); router.replace(`${path}?${n}`, { scroll: false }); };
  const vehicleRef = params.get("vehicle_id") ? { vehicle_id: +params.get("vehicle_id")! } : params.get("model_id") ? { model_id: +params.get("model_id")!, year: +params.get("year")!, engine: params.get("engine") ?? undefined } : null;
  const sponsored = p.offers.filter((o: any) => o.sponsored);

  return (
    <div className="wrap page stack big">
      <div className="stack">
        <div className="row"><h1>{p.name_ar}</h1><Demo on={p.is_demo} /></div>
        {p.description && <p>{p.description}</p>}
        <dl className="facts">
          {p.name_en && <><dt>الاسم الإنجليزي</dt><dd dir="ltr" style={{ textAlign: "right" }}>{p.name_en}</dd></>}
          {p.local_names.length > 0 && <><dt>أسماء متداولة</dt><dd>{p.local_names.join("، ")}</dd></>}
          {p.manufacturer && <><dt>الشركة المصنعة</dt><dd>{p.manufacturer}</dd></>}
          {p.oem_number && <><dt>رقم OEM</dt><dd><code>{p.oem_number}</code></dd></>}
          {p.alt_numbers.length > 0 && <><dt>أرقام بديلة</dt><dd className="row">{p.alt_numbers.map((n: string) => <code key={n}>{n}</code>)}</dd></>}
          <dt>مصدر البيانات</dt><dd>{p.source}{p.source_version && ` (${p.source_version})`}</dd>
        </dl>
      </div>

      <section className="panel mist">
        <h2>هل تناسب سيارتك؟</h2>
        {p.vehicle ? <div className="row"><span>{p.vehicle.label}</span><Badge kind={FIT[p.fit][1]}>{FIT[p.fit][0]}</Badge><button className="link" onClick={() => setPicking(!picking)}>غيّر السيارة</button></div>
          : <><p>حدد سيارتك لنقارنها ببيانات التوافق المسجلة.</p>{!picking && <div><button className="btn small ghost" onClick={() => setPicking(true)}>حدد سيارتك</button></div>}</>}
        {picking && <><VehiclePicker value={ref} onChange={setRef} vin={false} /><div><button className="btn small" disabled={!isReady(ref)} onClick={() => { router.replace(`${path}?${refQuery(ref)}`, { scroll: false }); setPicking(false); }}>تحقق من التوافق</button></div></>}
        {p.fit === "verify" && <p>لا يوجد توافق موثق لهذه السيارة. اطلب من التاجر التأكد برقم الهيكل قبل الدفع.</p>}
        {p.fitments.length > 0 && (
          <details><summary>السيارات المسجلة ({p.fitments.length})</summary>
            <ul>{p.fitments.map((f: any, i: number) => <li key={i}>{f.model}، {f.year_from} - {f.year_to}{f.engine && `، محرك ${f.engine}`}{f.trim && `، ${f.trim}`} <span className="muted">(المصدر: {f.source}{!f.confirmed && "، غير مؤكد"})</span></li>)}</ul></details>
        )}
      </section>

      <section className="stack">
        <div className="row apart">
          <h2>عروض التجار</h2>
          <div className="row">
            <select aria-label="المدينة" style={{ width: "auto" }} value={params.get("city") ?? ""} onChange={(e) => set("city", e.target.value)}><option value="">كل المدن</option>{meta?.cities.map((c) => <option key={c}>{c}</option>)}</select>
            <select aria-label="الترتيب" style={{ width: "auto" }} value={params.get("sort") ?? "best"} onChange={(e) => set("sort", e.target.value)}><option value="best">الأحدث تأكيداً ثم الأرخص</option><option value="price">الأقل سعراً</option><option value="recent">آخر تحديث</option></select>
          </div>
        </div>
        {!p.offers.length ? (
          <Empty title="غير متوفر حالياً"><p>لا يوجد عرض من تاجر مسجل لهذه القطعة. أرسل طلباً ونوصله للتجار.</p></Empty>
        ) : (
          <>
            {sponsored.length > 0 && <div className="sponsored"><div className="row"><Badge kind="info">إعلان ممول</Badge><span className="muted small-text">لا يؤثر على ترتيب المقارنة أسفله.</span></div>
              {sponsored.map((o: any) => <p key={o.id}><Link href={`/business/${o.business.id}`}>{o.business.name}</Link>، {CONDITIONS[o.condition]}، {money(o.price)}</p>)}</div>}
            <div className="table-wrap stackable">
              <table>
                <thead><tr><th>السعر</th><th>الحالة</th><th>التاجر</th><th>التوفر</th><th>الضمان</th><th>المصدر والتحديث</th><th></th></tr></thead>
                <tbody>{p.offers.map((o: any) => (
                  <tr key={o.id}>
                    <td data-label="السعر"><span className="price">{money(o.price)}</span></td>
                    <td data-label="الحالة"><div>{CONDITIONS[o.condition]}{o.brand && <div className="muted">{o.brand}</div>}{o.image && <img className="offer-img" src={o.image} alt={`${p.name_ar} لدى ${o.business.name}`} />}</div></td>
                    <td data-label="التاجر"><div><Link href={`/business/${o.business.id}`}>{o.business.name}</Link> <Demo on={o.business.is_demo} /><div className="muted">{[o.business.city, o.business.area].filter(Boolean).join("، ")}</div><Stars rating={o.business.rating} /></div></td>
                    <td data-label="التوفر">{o.quantity > 5 ? "متوفر" : `متبقي ${o.quantity}`}</td>
                    <td data-label="الضمان">{o.warranty || "غير محدد"}</td>
                    <td data-label="التحديث"><div>{SOURCE[o.price_source] ?? o.price_source}<div className="muted">{ago(o.confirmed_at)}</div>{o.freshness === "stale" && <Badge kind="warn">يحتاج إعادة تأكيد</Badge>}</div></td>
                    <td><div className="row"><button className="btn small" disabled={p.fit === "mismatch"} onClick={() => setOrder(o)}>اطلب</button><a className="link" href={tel(o.business.phone)}>اتصل</a>{o.business.whatsapp && <a className="link" href={whatsapp(o.business.whatsapp, `السلام عليكم، شفت عرضكم في اكشفلي على ${p.name_ar} بسعر ${money(o.price)}. هل ما زال متوفراً؟`)} target="_blank" rel="noreferrer">واتساب</a>}<a className="link" href={mapUrl(o.business)} target="_blank" rel="noreferrer">الموقع</a><ReportButton type="offer" id={o.id} kinds={["misleading_price", "unavailable", "wrong_part", "other"]} /></div></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <p className="hint">«أصلي بحسب المورد» يعني أن التاجر صرّح بذلك، ولم تفحصه المنصة.</p>
          </>
        )}
        <div><button className="btn ghost" onClick={() => setQuote(true)}>اطلب عروض أسعار لهذه القطعة</button></div>
      </section>

      <Modal title="تأكيد الطلب" open={!!order} onClose={() => setOrder(null)}>
        {order && (!user ? <LoginPrompt text="لإرسال الطلب ومتابعته" /> : (
          <Form submit="أرسل الطلب" onSubmit={async (f) => {
            await api("/orders", { json: { offer_id: order.id, quantity: +f.quantity, vehicle: vehicleRef, note: f.note || null, expected_price: order.price, confirm_understood: f.ok === "on" } });
            router.push("/requests?tab=orders");
          }}>
            <dl className="facts">
              <dt>القطعة</dt><dd>{p.name_ar}</dd>
              <dt>الحالة</dt><dd>{CONDITIONS[order.condition]}{order.brand && `، ${order.brand}`}</dd>
              <dt>السعر</dt><dd><b>{money(order.price)}</b>، أُكد في {date(order.confirmed_at)}</dd>
              <dt>التاجر</dt><dd>{order.business.name}، {order.business.city}</dd>
              <dt>السيارة</dt><dd>{p.vehicle ? <>{p.vehicle.label} <Badge kind={FIT[p.fit][1]}>{FIT[p.fit][0]}</Badge></> : "غير محددة، ولن يُتحقق من التوافق"}</dd>
              <dt>الإرجاع</dt><dd>{order.business.return_policy || "لم يحدد التاجر سياسة إرجاع. اسأله قبل الدفع"}</dd>
            </dl>
            <Field label="الكمية"><input name="quantity" type="number" min={1} max={order.quantity} defaultValue={1} required /></Field>
            <Field label="ملاحظة للتاجر (اختياري)"><textarea name="note" rows={2} maxLength={500} /></Field>
            <label className="check"><input type="checkbox" name="ok" required /><span>اطلعت على حالة القطعة وسعرها، وأعرف أن التوافق {p.fit === "confirmed" ? "موثق في الكتالوج ويؤكده التاجر عند الاستلام" : "يحتاج تأكيد التاجر قبل الدفع"}.</span></label>
            <p className="hint">الدفع عند الاستلام مباشرة للتاجر. يظهر له اسمك ورقم هاتفك.</p>
          </Form>
        ))}
      </Modal>
      <Modal title="طلب عروض أسعار" open={quote} onClose={() => setQuote(false)}>
        {user ? <QuoteForm part={p} onDone={() => router.push("/requests?tab=quotes")} /> : <LoginPrompt text="لإرسال الطلب واستلام العروض" />}
      </Modal>
    </div>
  );
}
export default function Page() { return <Suspense><PartPage /></Suspense>; }
