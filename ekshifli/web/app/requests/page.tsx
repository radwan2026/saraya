"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useRequireUser } from "@/components/app";
import { QuoteForm } from "@/components/quote-form";
import { Action, Badge, Empty, ErrorBox, Field, Form, Loading, Modal, ReportButton, Stars, Tabs, useTab } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { ago, BOOKING, CONDITIONS, date, dateTime, money, ORDER, tel, whatsapp } from "@/lib/format";

const FIT_TEXT: Record<string, [string, string]> = { confirmed: ["التوافق مؤكد", "ok"], mismatch: ["نبهك التاجر أنها لا تناسب سيارتك", "bad"], unknown: ["التوافق لم يؤكد بعد", "warn"] };

function Requests() {
  const user = useRequireUser();
  const [tab, setTab] = useTab(["orders", "quotes", "bookings"]);
  if (!user) return <div className="narrow page"><Loading /></div>;
  return (
    <div className="narrow page stack">
      <h1>طلباتي</h1>
      <Tabs items={[["orders", "طلبات القطع"], ["quotes", "عروض الأسعار"], ["bookings", "مواعيد الورش"]]} value={tab} onChange={setTab} />
      {tab === "orders" ? <Orders /> : tab === "quotes" ? <Quotes /> : <Bookings />}
    </div>
  );
}

const Contact = ({ b }: { b: any }) => <span className="row"><Link href={`/business/${b.id}`}>{b.name}</Link><a className="link" href={tel(b.phone)}>اتصل</a>{b.whatsapp && <a className="link" href={whatsapp(b.whatsapp)} target="_blank" rel="noreferrer">واتساب</a>}</span>;

function Review({ field, id, onDone }: { field: "order_id" | "booking_id"; id: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return <><button className="btn small ghost" onClick={() => setOpen(true)}>قيّم التجربة</button>
    <Modal title="تقييم التجربة" open={open} onClose={() => setOpen(false)}>
      <Form submit="أرسل التقييم" onSubmit={async (f) => { await api("/reviews", { json: { [field]: id, rating: +f.rating, comment: f.comment || null } }); setOpen(false); onDone(); }}>
        <Field label="التقييم"><select name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} من 5</option>)}</select></Field>
        <Field label="تعليق (اختياري)"><textarea name="comment" rows={3} maxLength={800} /></Field>
      </Form></Modal></>;
}

function Orders() {
  const { data, error, reload } = useApi<any[]>("/orders");
  const [returning, setReturning] = useState<any>(null);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="لا توجد طلبات"><Link className="btn" href="/parts">ابحث عن قطعة</Link></Empty>;
  const move = (id: number, json: object) => api(`/orders/${id}/status`, { json }).then(reload);
  return <><ul className="list">{data.map((o) => (
    <li key={o.id}>
      <div className="row apart"><h3>{o.part_name}{o.quantity > 1 && ` × ${o.quantity}`}</h3><Badge kind={ORDER[o.status][1]}>{ORDER[o.status][0]}</Badge></div>
      <div className="row apart"><span className="price">{money(o.total)}</span><span className="muted">طلب رقم {o.id}، {date(o.created_at)}</span></div>
      <p>{CONDITIONS[o.condition]}{o.vehicle && `، لسيارة ${o.vehicle.label}`}</p>
      {!["cancelled", "rejected", "returned"].includes(o.status) && <div><Badge kind={FIT_TEXT[o.fit_status]?.[1]}>{FIT_TEXT[o.fit_status]?.[0]}</Badge></div>}
      {o.status_reason && <p className="note plain">{o.status_reason}</p>}
      <Contact b={o.business} />
      <div className="row">
        {["pending", "confirmed"].includes(o.status) && <Action className="btn small danger" confirm="إلغاء هذا الطلب؟" done="أُلغي الطلب" run={() => move(o.id, { status: "cancelled" })}>ألغِ الطلب</Action>}
        {o.status === "completed" && !o.reviewed && <Review field="order_id" id={o.id} onDone={reload} />}
        {o.status === "completed" && <button className="btn small ghost" onClick={() => setReturning(o)}>اطلب إرجاع القطعة</button>}
        <ReportButton type="order" id={o.id} kinds={["wrong_part", "unavailable", "misleading_price", "behavior", "other"]} />
      </div>
    </li>))}</ul>
    <Modal title="طلب إرجاع" open={!!returning} onClose={() => setReturning(null)}>
      {returning && <Form submit="أرسل طلب الإرجاع" onSubmit={async (f) => { await move(returning.id, { status: "return_requested", reason: f.reason }); setReturning(null); }}>
        <p>سياسة التاجر: {returning.business.return_policy || "غير محددة"}</p><Field label="سبب الإرجاع"><textarea name="reason" required rows={3} maxLength={300} /></Field></Form>}
    </Modal></>;
}

function Quotes() {
  const { data, error, reload } = useApi<any[]>("/quote-requests");
  const params = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [accept, setAccept] = useState<any>(null);
  useEffect(() => { if (params.get("new") !== null) setOpen(true); }, [params]);
  const close = () => { setOpen(false); if (params.get("new") !== null) router.replace("/requests?tab=quotes"); };
  return (
    <>
      <div><button className="btn small" onClick={() => setOpen(true)}>طلب جديد</button></div>
      {error ? <ErrorBox error={error} retry={reload} /> : !data ? <Loading /> : !data.length ? <Empty title="لا توجد طلبات أسعار"><p>اكتب القطعة التي تبحث عنها، ويرد عليك تجار مدينتك بأسعارهم.</p></Empty> : (
        <ul className="list">{data.map((r) => (
          <li key={r.id}>
            <div className="row apart"><h3>{r.part_text}</h3><Badge kind={r.status === "open" ? "warn" : ""}>{r.status === "open" ? "يستقبل العروض" : r.status === "ordered" ? "تم اختيار عرض" : "مغلق"}</Badge></div>
            <p className="muted">{r.vehicle.label}، {r.city}، {ago(r.created_at)}</p>
            {r.note && <p>{r.note}</p>}
            {!r.quotes.length ? <p>لم يصل عرض بعد. سنرسل لك إشعاراً عند وصوله.</p> : (
              <div className="table-wrap stackable"><table><thead><tr><th>السعر</th><th>الحالة</th><th>التاجر</th><th>التوافق</th><th>الصلاحية</th><th></th></tr></thead><tbody>
                {r.quotes.map((q: any) => <tr key={q.id}>
                  <td data-label="السعر"><span className="price">{money(q.price)}</span></td>
                  <td data-label="الحالة"><div>{CONDITIONS[q.condition]}{q.brand && <div className="muted">{q.brand}</div>}{q.part_number && <code>{q.part_number}</code>}{q.warranty && <div>الضمان: {q.warranty}</div>}{q.note && <div className="muted">{q.note}</div>}</div></td>
                  <td data-label="التاجر"><div><Contact b={q.business} /><Stars rating={q.business.rating} /></div></td>
                  <td data-label="التوافق">{q.fit_confirmed ? <Badge kind="ok">أكده التاجر</Badge> : <Badge kind="warn">غير مؤكد</Badge>}</td>
                  <td data-label="الصلاحية">{q.expired ? "انتهى" : `حتى ${date(q.valid_until)}`}</td>
                  <td>{r.status === "open" && !q.expired && <button className="btn small" onClick={() => setAccept({ q, r })}>اختر العرض</button>}</td>
                </tr>)}</tbody></table></div>)}
            {r.status === "open" && <div><Action className="link" confirm="إغلاق الطلب وعدم استقبال عروض أخرى؟" run={() => api(`/quote-requests/${r.id}/close`, { method: "POST" }).then(reload)}>أغلق الطلب</Action></div>}
          </li>))}</ul>)}
      <Modal title="طلب عروض أسعار" open={open} onClose={close}><QuoteForm text={params.get("new") ?? ""} category={params.get("category") ?? ""} caseId={params.get("case") ?? undefined} onDone={() => { close(); reload(); }} /></Modal>
      <Modal title="تأكيد الطلب" open={!!accept} onClose={() => setAccept(null)}>
        {accept && <Form submit="أرسل الطلب" onSubmit={async (f) => {
          await api("/orders", { json: { quote_id: accept.q.id, case_id: accept.r.case_id, quantity: +f.quantity, expected_price: accept.q.price, confirm_understood: f.ok === "on" } });
          setAccept(null); router.push("/requests?tab=orders");
        }}>
          <p><b>{accept.r.part_text}</b>، {CONDITIONS[accept.q.condition]}، بسعر {money(accept.q.price)} من {accept.q.business.name}</p>
          <Field label="الكمية"><input name="quantity" type="number" min={1} max={100} defaultValue={1} required /></Field>
          <label className="check"><input type="checkbox" name="ok" required /><span>اطلعت على حالة القطعة وسعرها، وأعرف أن التوافق {accept.q.fit_confirmed ? "أكده التاجر على مسؤوليته" : "لم يؤكده التاجر بعد"}.</span></label>
          <p className="hint">يظهر للتاجر اسمك ورقم هاتفك، والدفع عند الاستلام.</p>
        </Form>}
      </Modal>
    </>
  );
}

function Bookings() {
  const { data, error, reload } = useApi<any[]>("/bookings");
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="لا توجد مواعيد"><Link className="btn" href="/workshops">ابحث عن ورشة</Link></Empty>;
  return <ul className="list">{data.map((b) => (
    <li key={b.id}>
      <div className="row apart"><h3>{dateTime(b.preferred_at)}</h3><Badge kind={BOOKING[b.status][1]}>{BOOKING[b.status][0]}</Badge></div>
      <Contact b={b.business} />
      <p className="pre">{b.complaint}</p>
      {b.status_reason && <p className="note plain">{b.status_reason}</p>}
      {b.case_id && <label className="check"><input type="checkbox" checked={b.share_case} onChange={(e) => api(`/bookings/${b.id}/share`, { json: { share_case: e.target.checked } }).then(reload)} /><span>مشاركة <Link href={`/cases/${b.case_id}`}>تقرير الكشف</Link> مع الورشة</span></label>}
      {b.status === "completed" && <div className="panel mist">
        <h3>نتيجة الفحص: {b.result_cause_name}</h3><p className="pre">{b.result_text}</p>
        {b.replaced_parts && <p>القطع المستبدلة: {b.replaced_parts}</p>}{b.cost != null && <p>التكلفة: {money(b.cost)}</p>}
        {b.customer_confirmed === null ? <div className="stack"><p>هل هذه النتيجة صحيحة؟{b.case_id && " عند الموافقة تُربط بتقرير الكشف."}</p><div className="row"><Action done="سُجلت موافقتك" run={() => api(`/bookings/${b.id}/confirm-result`, { json: { agree: true } }).then(reload)}>نعم، صحيحة</Action><Action className="btn small ghost" done="سُجل ردك" run={() => api(`/bookings/${b.id}/confirm-result`, { json: { agree: false } }).then(reload)}>لا، غير صحيحة</Action></div></div>
          : <p className="muted">{b.customer_confirmed ? "وافقت على هذه النتيجة." : "سجلت أن هذه النتيجة غير صحيحة."}</p>}
      </div>}
      <div className="row">
        {["requested", "confirmed"].includes(b.status) && <Action className="btn small danger" confirm="إلغاء هذا الموعد؟" run={() => api(`/bookings/${b.id}/status`, { json: { status: "cancelled" } }).then(reload)}>ألغِ الموعد</Action>}
        {b.status === "completed" && !b.reviewed && <Review field="booking_id" id={b.id} onDone={reload} />}
        <ReportButton type="booking" id={b.id} kinds={["behavior", "wrong_diagnosis", "safety", "other"]} />
      </div>
    </li>))}</ul>;
}
export default function Page() { return <Suspense><Requests /></Suspense>; }
