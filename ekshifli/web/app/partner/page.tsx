"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useApp, useRequireUser } from "@/components/app";
import { Action, Badge, Empty, ErrorBox, Field, Form, Loading, Modal, Tabs, useTab } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { ago, BOOKING, CONDITIONS, date, dateTime, money, ORDER, tel, URGENCY, whatsapp } from "@/lib/format";
import { shrinkImage } from "@/lib/media";

const STATUS: Record<string, [string, string]> = { pending: ["قيد مراجعة الإدارة", "warn"], approved: ["معتمد", "ok"], rejected: ["لم يُعتمد", "bad"], suspended: ["موقوف", "bad"] };
const clean = (f: Record<string, string>) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === "" ? null : v]));
const Conditions = ({ name = "condition", value }: { name?: string; value?: string }) => <select name={name} required defaultValue={value ?? ""}><option value="" disabled>اختر الحالة</option>{Object.entries(CONDITIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>;

function Partner() {
  const user = useRequireUser();
  const { data: b, error, loading, reload, setData } = useApi(user ? "/partner/business" : null);
  const seller = b && b.kind !== "workshop";
  const tabs: [string, string][] = !b || b.status !== "approved" ? [["profile", "ملف النشاط"]]
    : seller ? [["home", "الملخص"], ["orders", "الطلبات"], ...(b.kind === "merchant" ? [["quotes", "طلبات الأسعار"] as [string, string]] : []), ["offers", "المخزون"], ["import", "رفع ملف"], ["profile", "ملف النشاط"]]
      : [["home", "الملخص"], ["bookings", "المواعيد"], ["profile", "ملف النشاط"]];
  const [tab, setTab] = useTab(tabs.map(([k]) => k));
  if (error) return <div className="wrap page"><ErrorBox error={error} retry={reload} /></div>;
  if (!user || (loading && !b)) return <div className="wrap page"><Loading /></div>;
  if (!["merchant", "supplier", "workshop"].includes(user.role)) return <div className="narrow page"><Empty title="هذه اللوحة للتجار والورش"><p>حسابك مسجل كصاحب سيارة. لفتح لوحة نشاط، أنشئ حساباً برقم النشاط.</p></Empty></div>;
  return (
    <div className="wrap page stack">
      <div className="row"><h1>{b?.name ?? "أكمل ملف نشاطك"}</h1>{b && <Badge kind={STATUS[b.status][1]}>{STATUS[b.status][0]}</Badge>}</div>
      {b?.status_note && b.status !== "approved" && <p className="note bad">{b.status_note}</p>}
      {b?.status === "pending" && <p className="note">تراجع الإدارة بياناتك. يصلك إشعار عند الاعتماد، ثم تُفتح بقية اللوحة.</p>}
      {b?.kind === "supplier" && b.status === "approved" && <p className="note plain">عروضك كمورد تظهر للتجار المعتمدين فقط.</p>}
      {tabs.length > 1 && <Tabs items={tabs} value={tab} onChange={setTab} />}
      {tab === "home" ? <Home b={b} go={setTab} /> : tab === "orders" ? <Orders /> : tab === "quotes" ? <Quotes /> : tab === "offers" ? <Offers /> : tab === "import" ? <Import onDone={() => setTab("offers")} /> : tab === "bookings" ? <Bookings /> : <Profile b={b} role={user.role} onSaved={setData} />}
    </div>
  );
}

const Stat = ({ n, label, hot }: { n: React.ReactNode; label: string; hot?: boolean }) => <div className={`stat ${hot ? "hot" : ""}`}><b>{n}</b><span>{label}</span></div>;

function Home({ b, go }: { b: any; go: (t: string) => void }) {
  const { data: s, error } = useApi("/partner/stats");
  if (error) return <ErrorBox error={error} />;
  if (!s) return <Loading />;
  const plan = b.plan_until ? <p className="muted">الاشتراك ساري حتى {date(b.plan_until)}{b.plan_fee ? ` (${money(b.plan_fee)} شهرياً)` : ""}</p> : null;
  if (b.kind === "workshop") return <div className="stack"><div className="stats"><Stat n={s.new_bookings} label="مواعيد تنتظر ردك" hot={s.new_bookings > 0} /><Stat n={s.active} label="مواعيد نشطة" /><Stat n={s.completed_30d} label="اكتملت خلال 30 يوماً" /><Stat n={money(s.revenue_30d)} label="إيراد 30 يوماً" /><Stat n={money(s.commission_30d)} label="عمولة المنصة" /></div>{plan}<div className="row"><button className="btn small" onClick={() => go("bookings")}>افتح المواعيد</button><Link className="btn small ghost" href={`/business/${b.id}`}>صفحتي كما يراها العميل</Link></div></div>;
  return <div className="stack">
    {s.needs_confirm > 0 && <div className="note"><p>عندك {s.needs_confirm} عرض يحتاج تأكيد السعر والتوفر{s.expired > 0 && `، منها ${s.expired} اختفى من السوق`}.</p><button className="btn small" onClick={() => go("offers")}>راجع العروض</button></div>}
    <div className="stats"><Stat n={s.new_orders} label="طلبات تنتظر ردك" hot={s.new_orders > 0} /><Stat n={s.active_offers} label="عروض نشطة" /><Stat n={s.completed_30d} label="طلبات مكتملة في 30 يوماً" /><Stat n={money(s.revenue_30d)} label="مبيعات 30 يوماً" /><Stat n={money(s.commission_30d)} label="عمولة المنصة" /><Stat n={s.quotes_30d} label="عروض أسعار أرسلتها" /><Stat n={s.availability_pct == null ? "لا بيانات" : `${s.availability_pct}%`} label="توفر القطع عند الطلب" /></div>
    {plan}<div className="row"><button className="btn small" onClick={() => go("orders")}>افتح الطلبات</button><button className="btn small ghost" onClick={() => go("import")}>ارفع المخزون من ملف</button>{b.kind === "merchant" ? <Link className="btn small ghost" href={`/business/${b.id}`}>صفحتي كما يراها العميل</Link> : null}</div>
  </div>;
}

function Reason({ title, onSend, onClose, stock }: { title: string; onSend: (f: Record<string, string>) => Promise<unknown>; onClose: () => void; stock?: boolean }) {
  return <Modal title={title} open onClose={onClose}><Form submit="أرسل الاعتذار" onSubmit={onSend}><Field label="السبب"><textarea name="reason" required rows={3} maxLength={300} /></Field>{stock && <label className="check"><input type="checkbox" name="unavailable" /><span>القطعة غير متوفرة فعلياً (تصبح كميتها صفراً ويختفي العرض)</span></label>}</Form></Modal>;
}
const Customer = ({ c }: { c: any }) => <p className="row"><b>{c.name}</b><a className="link" href={tel(c.phone)}>اتصل <span dir="ltr">{c.phone}</span></a><a className="link" href={whatsapp(c.phone)} target="_blank" rel="noreferrer">واتساب</a></p>;
const CarLine = ({ v }: { v: any }) => v ? <p>{v.label}{v.trim && `، ${v.trim}`} {v.vin && <>هيكل <code>{v.vin}</code></>}</p> : <p className="muted">لم يحدد العميل سيارته</p>;

function Orders() {
  const { data, error, reload } = useApi<any[]>("/partner/orders");
  const [reject, setReject] = useState<number | null>(null);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="لا توجد طلبات بعد"><p>تصلك هنا طلبات العملاء على عروضك.</p></Empty>;
  const move = (id: number, status: string, extra = {}) => api(`/orders/${id}/status`, { json: { status, ...extra } }).then(reload);
  const NEXT: Record<string, [string, string]> = { pending: ["confirmed", "أكد التوفر"], confirmed: ["ready", "جاهز للاستلام"], ready: ["completed", "استلمه العميل"] };
  return <><ul className="list">{data.map((o) => <li key={o.id}>
    <div className="row apart"><h3>{o.part_name} × {o.quantity}</h3><Badge kind={ORDER[o.status][1]}>{o.status === "pending" ? "ينتظر ردك" : ORDER[o.status][0]}</Badge></div>
    <div className="row apart"><span><span className="price">{money(o.total)}</span> {CONDITIONS[o.condition]}</span><span className="muted">رقم {o.id}، {ago(o.created_at)}</span></div>
    <CarLine v={o.vehicle} />{o.note && <p className="note plain">{o.note}</p>}{o.status_reason && <p className="note plain">{o.status_reason}</p>}<Customer c={o.customer} />
    <div className="row">
      {NEXT[o.status] && <Action run={() => move(o.id, NEXT[o.status][0])}>{NEXT[o.status][1]}</Action>}
      {["pending", "confirmed", "ready"].includes(o.status) && <button className="btn small danger" onClick={() => setReject(o.id)}>اعتذر</button>}
      {["pending", "confirmed"].includes(o.status) && (o.fit_status === "confirmed" ? <Badge kind="ok">التوافق مؤكد</Badge> : <><Action className="btn small ghost" done="أُبلغ العميل" run={() => api(`/partner/orders/${o.id}/fit`, { json: { fit_status: "confirmed" } }).then(reload)}>أكد التوافق</Action>{o.fit_status !== "mismatch" && <Action className="btn small ghost" done="أُبلغ العميل" run={() => api(`/partner/orders/${o.id}/fit`, { json: { fit_status: "mismatch" } }).then(reload)}>لا تناسب سيارته</Action>}</>)}
      {o.status === "return_requested" && <><Action confirm="تأكيد استلام القطعة المرجعة؟" run={() => move(o.id, "returned")}>استلمت المرتجع</Action><Action className="btn small ghost" run={() => move(o.id, "completed")}>لا أقبل الإرجاع</Action></>}
      {o.commission > 0 && <span className="muted">عمولة المنصة {money(o.commission)}</span>}
    </div></li>)}</ul>
    {reject && <Reason title="الاعتذار عن الطلب" stock onClose={() => setReject(null)} onSend={async (f) => { await move(reject, "rejected", { reason: f.reason, unavailable: f.unavailable === "on" }); setReject(null); }} />}</>;
}

function Quotes() {
  const { data, error, reload } = useApi<any[]>("/partner/quote-requests");
  const { toast } = useApp();
  const [r, setR] = useState<any>(null);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  return <>{!data.length ? <Empty title="لا توجد طلبات أسعار مفتوحة"><p>تظهر هنا طلبات مدينتك في تخصصاتك.</p></Empty> : <ul className="list">{data.map((x) => <li key={x.id}>
    <div className="row apart"><h3>{x.part_text}</h3><span className="muted">{ago(x.created_at)}</span></div><CarLine v={x.vehicle} />{x.note && <p>{x.note}</p>}
    <div className="row">{x.mine && <span>عرضك: <b>{money(x.mine.price)}</b>{x.mine.expired && " (انتهت صلاحيته)"}</span>}<button className={`btn small ${x.mine ? "ghost" : ""}`} onClick={() => setR(x)}>{x.mine ? "عدّل العرض" : "أرسل سعرك"}</button></div></li>)}</ul>}
    <Modal title={r ? `سعرك على ${r.part_text}` : ""} open={!!r} onClose={() => setR(null)}>{r && <Form submit="أرسل العرض" onSubmit={async (f) => { await api(`/partner/quote-requests/${r.id}/quote`, { method: "PUT", json: { ...clean(f), fit_confirmed: f.fit_confirmed === "on" } }); setR(null); toast("وصل عرضك للعميل"); reload(); }}>
      <CarLine v={r.vehicle} />
      <div className="grid-fields"><Field label="السعر (د.ل)"><input name="price" type="number" step="0.01" min="0.01" required defaultValue={r.mine?.price} /></Field><Field label="الحالة"><Conditions value={r.mine?.condition} /></Field><Field label="الشركة المصنعة"><input name="brand" maxLength={80} defaultValue={r.mine?.brand ?? ""} /></Field><Field label="رقم القطعة"><input name="part_number" dir="ltr" maxLength={60} defaultValue={r.mine?.part_number ?? ""} /></Field><Field label="الضمان"><input name="warranty" maxLength={120} defaultValue={r.mine?.warranty ?? ""} /></Field><Field label="صلاحية العرض (أيام)"><input name="valid_days" type="number" min={1} max={14} defaultValue={3} required /></Field></div>
      <Field label="ملاحظة"><textarea name="note" rows={2} maxLength={500} defaultValue={r.mine?.note ?? ""} /></Field>
      <label className="check"><input type="checkbox" name="fit_confirmed" defaultChecked={r.mine?.fit_confirmed} /><span>تأكدت من توافق القطعة مع هذه السيارة، وأتحمل صحة ذلك</span></label></Form>}</Modal></>;
}

function Offers() {
  const { data, error, reload } = useApi<any[]>("/partner/offers");
  const { toast } = useApp();
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [q, setQ] = useState("");
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const old = data.filter((o) => o.status === "active" && o.freshness !== "fresh");
  const list = data.filter((o) => !q || `${o.part.name_ar} ${o.part.oem_number ?? ""} ${o.sku ?? ""} ${o.brand ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const confirm = (ids: number[]) => api("/partner/offers/confirm", { json: ids }).then(reload);
  return <div className="stack">
    <div className="row"><button className="btn small" onClick={() => setAdding(true)}>أضف قطعة</button>{old.length > 0 && <Action className="btn small ghost" confirm={`تأكيد أن أسعار وتوفر ${old.length} عرضاً ما زالت صحيحة؟`} done="تجدد تأكيد العروض" run={() => confirm(old.map((o) => o.id))}>أكد كل العروض القديمة ({old.length})</Action>}</div>
    {data.length > 5 && <input aria-label="بحث في المخزون" placeholder="ابحث في مخزونك" value={q} onChange={(e) => setQ(e.target.value)} />}
    {!data.length ? <Empty title="المخزون فارغ"><p>أضف قطعة واحدة، أو ارفع ملف CSV أو Excel من تبويب «رفع ملف».</p></Empty> : <div className="table-wrap stackable"><table><thead><tr><th>القطعة</th><th>الحالة</th><th>السعر</th><th>الكمية</th><th>الظهور</th><th></th></tr></thead><tbody>{list.map((o) => <tr key={o.id}>
      <td data-label="القطعة"><div>{o.part.name_ar} {o.part.oem_number && <code>{o.part.oem_number}</code>}{o.part.status === "pending" && <div><Badge kind="warn">تنتظر مراجعة الكتالوج</Badge></div>}{o.image && <img className="offer-img" src={o.image} alt="" />}</div></td>
      <td data-label="الحالة"><div>{CONDITIONS[o.condition]}{o.brand && <div className="muted">{o.brand}</div>}</div></td><td data-label="السعر"><span className="price">{money(o.price)}</span></td><td data-label="الكمية">{o.quantity}</td>
      <td data-label="الظهور"><div>{o.status === "blocked" ? <Badge kind="bad">أوقفته الإدارة</Badge> : o.status === "hidden" ? <Badge>مخفي</Badge> : o.part.status !== "approved" ? <Badge kind="warn">بعد المراجعة</Badge> : !o.quantity ? <Badge>نفدت الكمية</Badge> : o.freshness === "expired" ? <Badge kind="bad">انتهت مدته</Badge> : o.freshness === "stale" ? <Badge kind="warn">يحتاج تأكيداً</Badge> : <Badge kind="ok">ظاهر</Badge>}<div className="muted small-text">أُكد {ago(o.confirmed_at)}</div></div></td>
      <td><div className="row">{o.status === "active" && o.freshness !== "fresh" && <Action done="تجدد التأكيد" run={() => confirm([o.id])}>ما زال صحيحاً</Action>}{o.status !== "blocked" && <button className="link" onClick={() => setEdit(o)}>عدّل</button>}
        <label className="link">صورة<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const form = new FormData(); form.set("file", await shrinkImage(f), "photo.jpg"); await api(`/partner/offers/${o.id}/image`, { form }).then(reload).catch((x) => toast(x.message, true)); }} /></label>
        <Action className="link" confirm="حذف العرض؟" run={() => api(`/partner/offers/${o.id}`, { method: "DELETE" }).then(reload)}>حذف</Action></div></td></tr>)}</tbody></table></div>}
    <Modal title="إضافة قطعة" open={adding} onClose={() => setAdding(false)}><AddOffer onDone={() => { setAdding(false); reload(); }} /></Modal>
    <Modal title="تعديل العرض" open={!!edit} onClose={() => setEdit(null)}>{edit && <Form submit="احفظ" onSubmit={async (f) => { await api(`/partner/offers/${edit.id}`, { method: "PATCH", json: { ...f, status: f.visible === "on" ? "active" : "hidden" } }); setEdit(null); reload(); }}>
      <p><b>{edit.part.name_ar}</b></p><div className="grid-fields"><Field label="السعر (د.ل)"><input name="price" type="number" step="0.01" min="0.01" required defaultValue={edit.price} /></Field><Field label="الكمية"><input name="quantity" type="number" min={0} required defaultValue={edit.quantity} /></Field></div><Field label="الضمان"><input name="warranty" maxLength={120} defaultValue={edit.warranty ?? ""} /></Field><label className="check"><input type="checkbox" name="visible" defaultChecked={edit.status === "active"} /><span>ظاهر في السوق</span></label></Form>}</Modal>
  </div>;
}

function AddOffer({ onDone }: { onDone: () => void }) {
  const { meta, toast } = useApp();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<any[] | null>(null);
  const [part, setPart] = useState<any>(null);
  const [scan, setScan] = useState<any>(null);
  const look = async (text: string) => setFound(await api(`/partner/lookup?q=${encodeURIComponent(text)}`));
  const canScan = typeof window !== "undefined" && "BarcodeDetector" in window;
  async function photo(file: File, label: boolean) {
    try {
      if (label) {
        const form = new FormData();
        form.set("file", await shrinkImage(file), "label.jpg");
        const r = await api("/partner/scan-label", { form });
        setScan(r);
        if (r.match) return setPart(r.match);
        setQ(r.part_number ?? r.barcode ?? r.name ?? "");
        if (r.part_number || r.barcode || r.name) await look(r.part_number ?? r.barcode ?? r.name);
      } else {
        const [code] = await new (window as any).BarcodeDetector().detect(await createImageBitmap(file));
        if (!code) return toast("لم يظهر باركود واضح في الصورة", true);
        setQ(code.rawValue);
        await look(code.rawValue);
      }
    } catch (e) { toast((e as Error).message, true); }
  }
  if (!part) return <div className="stack">
    <form className="search" onSubmit={(e) => { e.preventDefault(); look(q).catch((x) => toast(x.message, true)); }}><input aria-label="رقم القطعة أو اسمها" placeholder="رقم القطعة أو الباركود أو الاسم" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /><button className="btn small">ابحث</button></form>
    <div className="row">{canScan && <label className="btn small ghost">صوّر الباركود<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && photo(e.target.files[0], false)} /></label>}{meta?.ai && <label className="btn small ghost">صوّر ملصق القطعة<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && photo(e.target.files[0], true)} /></label>}</div>
    {found && <ul className="list">{found.map((p) => <li key={p.id}><button className="link" style={{ textAlign: "start" }} onClick={() => setPart(p)}>{p.name_ar} {p.oem_number && <code>{p.oem_number}</code>} {p.manufacturer}</button></li>)}</ul>}
    {found && <div className="stack">{!found.length && <p>غير موجودة في الكتالوج.</p>}<div><button className="btn small ghost" onClick={() => setPart({ isNew: true })}>أضفها كقطعة جديدة</button></div></div>}
  </div>;
  return <Form submit="انشر العرض" onSubmit={async (f) => { await api("/partner/offers", { json: { ...clean(f), part_id: part.id } }); toast(part.isNew ? "حُفظ العرض، ويظهر بعد مراجعة القطعة" : "نُشر العرض"); onDone(); }}>
    {part.isNew ? <><p className="hint">تراجع الإدارة القطعة الجديدة قبل ظهورها للعملاء.</p><div className="grid-fields"><Field label="اسم القطعة"><input name="new_name" required minLength={2} maxLength={120} defaultValue={scan?.name ?? (/\d{4}/.test(q) ? "" : q)} /></Field><Field label="رقم القطعة"><input name="new_number" dir="ltr" maxLength={60} defaultValue={scan?.part_number ?? (/\d{4}/.test(q) ? q : "")} /></Field><Field label="الفئة"><select name="new_category" required defaultValue=""><option value="" disabled>اختر الفئة</option>{Object.entries(meta?.categories ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div></> : <p><b>{part.name_ar}</b> {part.oem_number && <code>{part.oem_number}</code>} <button type="button" className="link" onClick={() => setPart(null)}>غيّرها</button></p>}
    <div className="grid-fields"><Field label="السعر (د.ل)"><input name="price" type="number" step="0.01" min="0.01" required /></Field><Field label="الكمية"><input name="quantity" type="number" min={0} required defaultValue={1} /></Field><Field label="الحالة"><Conditions /></Field><Field label="الشركة المصنعة"><input name="brand" maxLength={80} defaultValue={scan?.brand ?? ""} /></Field><Field label="الضمان"><input name="warranty" maxLength={120} placeholder="مثال: 3 أشهر" /></Field><Field label="رمز المخزون (اختياري)"><input name="sku" dir="ltr" maxLength={60} /></Field></div>
  </Form>;
}

const ACTIONS: Record<string, string> = { new_part: "قطعة جديدة للمراجعة", new_offer: "عرض جديد", update: "تحديث" };
function Import({ onDone }: { onDone: () => void }) {
  const { toast } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [p, setP] = useState<any>(null);
  const [cond, setCond] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(f: File, mapping?: Record<string, number>, commit = false, condition = cond) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", f);
      if (mapping) form.set("mapping", JSON.stringify(mapping));
      form.set("default_condition", condition);
      if (commit) form.set("commit", "true");
      const r = await api("/partner/import", { form });
      if (!r.committed) return setP(r);
      toast(`اكتمل الرفع: ${r.result.new_offer + r.result.new_part} عرض جديد و${r.result.update} تحديث`);
      onDone();
    } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  }
  const template = "data:text/csv;charset=utf-8," + encodeURIComponent("\ufeffاسم القطعة,رقم القطعة,السعر,الكمية,الحالة,الشركة المصنعة,رمز المخزون,الضمان\n");
  return <div className="stack">
    <p>ارفع ملف CSV أو Excel (xlsx). تراجع النتيجة قبل حفظ أي شيء.</p>
    <div className="row"><label className="btn small">{file ? "اختر ملفاً آخر" : "اختر الملف"}<input type="file" accept=".csv,.xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setFile(f); setP(null); send(f); } }} /></label><a className="btn small ghost" href={template} download="ekshifli-template.csv">نزّل القالب</a>{file && <span className="muted">{file.name}</span>}</div>
    {busy && <Loading text="جارٍ قراءة الملف" />}
    {p && file && <>
      <div className="panel mist"><h2>ربط الأعمدة</h2><div className="grid-fields">{Object.entries(p.fields as Record<string, string>).map(([k, label]) => <Field key={k} label={label}><select value={p.mapping[k] ?? -1} onChange={(e) => { const m = { ...p.mapping, [k]: +e.target.value }; if (m[k] < 0) delete m[k]; send(file, m); }}><option value={-1}>غير موجود</option>{p.columns.map((c: string, i: number) => <option key={i} value={i}>{c || `عمود ${i + 1}`}</option>)}</select></Field>)}
        <Field label="حالة القطع عند غيابها"><select value={cond} onChange={(e) => { setCond(e.target.value); send(file, p.mapping, false, e.target.value); }}><option value="">اعتبرها خطأ</option>{Object.entries(CONDITIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field></div></div>
      <div className="stats"><Stat n={p.summary.new_offer} label="عروض جديدة" /><Stat n={p.summary.update} label="تحديثات" /><Stat n={p.summary.new_part} label="قطع جديدة للمراجعة" /><Stat n={p.summary.errors} label="أسطر بها أخطاء لن تُحفظ" hot={p.summary.errors > 0} /></div>
      <div><button className="btn" disabled={busy || p.total === p.summary.errors} onClick={() => send(file, p.mapping, true)}>احفظ {p.total - p.summary.errors} سطراً في المخزون</button></div>
      <div className="table-wrap"><table><thead><tr><th>السطر</th><th>القطعة</th><th>الرقم</th><th>السعر</th><th>الكمية</th><th>النتيجة</th></tr></thead><tbody>{p.rows.map((r: any) => <tr key={r.line}><td>{r.line}</td><td>{r.name}{r.match && r.match !== r.name && <div className="muted">{r.match}</div>}</td><td>{r.number && <code>{r.number}</code>}</td><td>{money(r.price)}</td><td>{r.quantity}</td><td>{r.error ? <Badge kind="bad">{r.error}</Badge> : ACTIONS[r.action]}</td></tr>)}</tbody></table></div>
    </>}
  </div>;
}

function Bookings() {
  const { meta } = useApp();
  const { data, error, reload } = useApi<any[]>("/partner/bookings");
  const [reject, setReject] = useState<number | null>(null);
  const [result, setResult] = useState<any>(null);
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="لا توجد مواعيد"><p>تصلك هنا طلبات الفحص من العملاء.</p></Empty>;
  const move = (id: number, json: object) => api(`/bookings/${id}/status`, { json }).then(reload);
  return <><ul className="list">{data.map((b) => <li key={b.id}>
    <div className="row apart"><h3>{dateTime(b.preferred_at)}</h3><Badge kind={BOOKING[b.status][1]}>{b.status === "requested" ? "ينتظر ردك" : BOOKING[b.status][0]}</Badge></div>
    <CarLine v={b.vehicle} /><p className="pre">{b.complaint}</p><Customer c={b.customer} />
    {b.case && <details className="panel mist"><summary>تقرير الكشف الذي شاركه العميل</summary><div className="stack">
      {b.case.report?.safety?.length > 0 && <p className="note bad">{URGENCY[b.case.report.urgency]}: {b.case.report.safety.map((s: any) => s.title).join("، ")}</p>}
      {b.case.description && <p className="pre">{b.case.description}</p>}{b.case.codes.length > 0 && <p>الرموز: {b.case.codes.map((c: string) => <code key={c}>{c}</code>)}</p>}
      {b.case.report && <><h3>المعطيات</h3><ul>{b.case.report.evidence.map((e: string) => <li key={e}>{e}</li>)}</ul><h3>أسباب مرتبة للفحص</h3><ol>{b.case.report.causes.map((c: any) => <li key={c.key}>{c.name}: {c.next}</li>)}</ol></>}
      <div className="thumbs">{b.case.media.map((m: any) => m.kind === "image" ? <a className="thumb" key={m.id} href={m.url} target="_blank" rel="noreferrer"><img src={m.url} alt="صورة من العميل" /></a> : <audio key={m.id} controls src={m.url} />)}</div>{b.status === "requested" && <p className="hint">تظهر الصور والتسجيلات بعد تأكيد الموعد.</p>}</div></details>}
    {b.status === "completed" && <p>النتيجة: <b>{b.result_cause_name}</b>. {b.customer_confirmed === null ? "ينتظر تأكيد العميل" : b.customer_confirmed ? "أكدها العميل" : "لم يوافق عليها العميل"}{b.cost != null && `. التكلفة ${money(b.cost)}`}{b.commission > 0 && `، عمولة المنصة ${money(b.commission)}`}</p>}
    <div className="row">{b.status === "requested" && <Action run={() => move(b.id, { status: "confirmed" })}>أكد الموعد</Action>}{b.status === "confirmed" && <Action className="btn small ghost" run={() => move(b.id, { status: "inspecting" })}>بدأ الفحص</Action>}{["confirmed", "inspecting"].includes(b.status) && <button className="btn small" onClick={() => setResult(b)}>سجّل النتيجة</button>}{["requested", "confirmed"].includes(b.status) && <button className="btn small danger" onClick={() => setReject(b.id)}>اعتذر</button>}</div>
  </li>)}</ul>
    {reject && <Reason title="الاعتذار عن الموعد" onClose={() => setReject(null)} onSend={async (f) => { await move(reject, { status: "rejected", reason: f.reason }); setReject(null); }} />}
    <Modal title="نتيجة الفحص" open={!!result} onClose={() => setResult(null)}>{result && <Form submit="احفظ النتيجة" onSubmit={async (f) => { await api(`/partner/bookings/${result.id}/result`, { json: clean(f) }); setResult(null); reload(); }}>
      <Field label="السبب الفعلي"><select name="cause" required defaultValue=""><option value="" disabled>اختر السبب</option>{Object.entries(meta?.causes ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="other">سبب غير موجود في القائمة</option></select></Field>
      <Field label="ماذا وجدت وماذا أصلحت؟"><textarea name="text" required minLength={2} maxLength={2000} rows={4} /></Field><Field label="القطع المستبدلة"><input name="replaced_parts" maxLength={1000} /></Field><Field label="التكلفة الإجمالية (د.ل)"><input name="cost" type="number" min={0} step="0.01" /></Field><p className="hint">يراجع العميل النتيجة ويؤكدها قبل ربطها بحالته.</p></Form>}</Modal></>;
}

function Profile({ b, role, onSaved }: { b: any; role: string; onSaved: (b: any) => void }) {
  const { meta, toast, refresh } = useApp();
  const [spec, setSpec] = useState<string[]>(b?.specialties ?? []);
  const [pos, setPos] = useState<{ lat: number | null; lng: number | null }>({ lat: b?.lat ?? null, lng: b?.lng ?? null });
  const [key, setKey] = useState("");
  if (!meta) return <Loading />;
  const names = role === "workshop" ? meta.specialties : meta.categories;
  return <div className="stack big" style={{ maxWidth: "46rem" }}>
    <Form submit={b ? "احفظ التعديلات" : "أرسل للمراجعة"} onSubmit={async (f) => { onSaved(await api("/partner/business", { method: "PUT", json: { ...clean(f), ...pos, specialties: spec } })); refresh(); toast(b ? "حُفظت التعديلات" : "وصل ملفك إلى الإدارة للمراجعة"); }}>
      {b?.status === "approved" && <p className="hint">تغيير الاسم أو المدينة أو العنوان يعيد الملف إلى المراجعة.</p>}
      <div className="grid-fields"><Field label="اسم النشاط"><input name="name" required minLength={2} maxLength={100} defaultValue={b?.name} /></Field><Field label="المدينة"><select name="city" defaultValue={b?.city ?? "طرابلس"}>{meta.cities.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="المنطقة"><input name="area" maxLength={60} defaultValue={b?.area ?? ""} /></Field><Field label="العنوان"><input name="address" maxLength={200} defaultValue={b?.address ?? ""} /></Field><Field label="هاتف النشاط"><input name="phone" type="tel" dir="ltr" required defaultValue={b?.phone} /></Field><Field label="واتساب"><input name="whatsapp" type="tel" dir="ltr" defaultValue={b?.whatsapp ?? ""} /></Field></div>
      <Field label="أوقات الدوام"><input name="hours" maxLength={200} placeholder="السبت إلى الخميس، 9 صباحاً - 7 مساءً" defaultValue={b?.hours ?? ""} /></Field>
      <div className="field"><span className="label">{role === "workshop" ? "التخصصات" : "فئات القطع التي تبيعها"}</span><div className="choices">{Object.entries(names).map(([k, v]) => <button type="button" key={k} aria-pressed={spec.includes(k)} onClick={() => setSpec((s) => s.includes(k) ? s.filter((x) => x !== k) : [...s, k])}>{v}</button>)}</div>{role === "merchant" && <span className="hint">تصلك طلبات الأسعار في هذه الفئات. بدون اختيار تصلك كل الطلبات.</span>}</div>
      <Field label="نبذة"><textarea name="description" rows={3} maxLength={1500} defaultValue={b?.description ?? ""} /></Field>
      <Field label="سياسة الإرجاع والضمان" hint="تظهر للعميل قبل إرسال الطلب"><textarea name="return_policy" rows={3} maxLength={1500} defaultValue={b?.return_policy ?? ""} /></Field>
      <div className="row"><button type="button" className="btn small ghost" onClick={() => navigator.geolocation?.getCurrentPosition((p) => { setPos({ lat: p.coords.latitude, lng: p.coords.longitude }); toast("حُدد الموقع. احفظ الملف لتثبيته"); }, () => toast("لم يُسمح بتحديد الموقع", true))}>حدد موقعي الحالي على الخريطة</button><span className="muted">{pos.lat ? "الموقع محدد" : "الموقع غير محدد"}</span></div>
    </Form>
    {b?.api_allowed && b.kind !== "workshop" && <section className="panel"><h2>ربط نظام المخزون</h2><p>يرسل نظامك المخزون إلى <code>/api/integrations/inventory</code> مع الترويسة <code>X-API-Key</code>.</p>{key ? <p className="note">انسخ المفتاح الآن، فلن يظهر مرة أخرى: <code>{key}</code></p> : <div><Action className="btn small ghost" confirm={b.has_api_key ? "إصدار مفتاح جديد يوقف المفتاح الحالي. متابعة؟" : undefined} run={async () => setKey((await api("/partner/api-key", { method: "POST" })).key)}>{b.has_api_key ? "أصدر مفتاحاً جديداً" : "أصدر مفتاحاً"}</Action></div>}</section>}
  </div>;
}
export default function Page() { return <Suspense><Partner /></Suspense>; }
