"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useApp, useRequireUser } from "@/components/app";
import { Action, Badge, Demo, Empty, ErrorBox, Field, Form, Loading, Modal, REPORT_KINDS, Tabs, useTab } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { ago, CONDITIONS, date, money, URGENCY } from "@/lib/format";

const TABS: [string, string][] = [["home", "المؤشرات"], ["businesses", "الأنشطة"], ["catalog", "الكتالوج"], ["offers", "العروض"], ["cases", "تدقيق الحالات"], ["reports", "البلاغات"], ["users", "المستخدمون"], ["settings", "الإعدادات"], ["audit", "السجل"]];
const KIND: Record<string, string> = { merchant: "تاجر", workshop: "ورشة", supplier: "مورد", customer: "عميل", admin: "إدارة" };
const Stat = ({ n, label, hot }: { n: React.ReactNode; label: string; hot?: boolean }) => <div className={`stat ${hot ? "hot" : ""}`}><b>{n ?? "لا بيانات"}</b><span>{label}</span></div>;
const pct = (v: number | null) => (v == null ? null : `${v}%`);

function Admin() {
  const user = useRequireUser();
  const [tab, setTab] = useTab(TABS.map(([k]) => k));
  if (!user) return <div className="wrap page"><Loading /></div>;
  if (user.role !== "admin") return <div className="narrow page"><Empty title="هذه الصفحة للإدارة فقط" /></div>;
  const View = { home: Dashboard, businesses: Businesses, catalog: Catalog, offers: Offers, cases: Cases, reports: Reports, users: Users, settings: Settings, audit: Audit }[tab]!;
  return <div className="wrap page stack"><h1>إدارة المنصة</h1><Tabs items={TABS} value={tab} onChange={setTab} /><View /></div>;
}

/** يجمع حالات التحميل والخطأ والفراغ للقوائم الإدارية. */
function Show<T>({ s, empty, children }: { s: { data: T | null; error: any; reload: () => void }; empty?: string; children: (d: T) => React.ReactNode }) {
  if (s.error) return <ErrorBox error={s.error} retry={s.reload} />;
  if (!s.data) return <Loading />;
  if (empty && Array.isArray(s.data) && !s.data.length) return <Empty title={empty} />;
  return <>{children(s.data)}</>;
}

const GROUPS: [string, string][] = [["method", "حسب وسيلة الإدخال"], ["make", "حسب ماركة السيارة"], ["cause", "حسب السبب المؤكد"]];
function Dashboard() {
  const [days, setDays] = useState(30);
  const s = useApi(`/admin/dashboard?days=${days}`);
  return <div className="stack big"><div className="row"><select aria-label="المدة" style={{ width: "auto" }} value={days} onChange={(e) => setDays(+e.target.value)}>{[7, 30, 90, 365].map((d) => <option key={d} value={d}>آخر {d} يوماً</option>)}</select></div>
    <Show s={s}>{(d: any) => <>
      <section className="stack"><h2>الكشف</h2><div className="stats"><Stat n={d.cases.started} label="كشوفات بدأت" /><Stat n={d.cases.completed} label="تقارير صدرت" /><Stat n={pct(d.cases.conversion_pct)} label="تحولت إلى طلب أو حجز" /><Stat n={d.cases.danger} label="حالات عاجلة" /></div>
        {d.cases.daily.length > 0 && <figure style={{ margin: 0 }}><div className="days">{d.cases.daily.map((x: any) => <div key={x.day} title={`${x.day}: ${x.count}`} style={{ height: `${(100 * x.count) / Math.max(...d.cases.daily.map((y: any) => y.count))}%` }} />)}</div><figcaption className="hint">الكشوفات في الأيام التي سُجل فيها كشف، والأعلى {Math.max(...d.cases.daily.map((x: any) => x.count))} في اليوم</figcaption></figure>}</section>
      <section className="stack"><h2>جودة التشخيص</h2><p className="muted">تُحسب من الحالات التي أكدها فحص وقبلها التدقيق فقط.</p><div className="stats"><Stat n={pct(d.quality.top3_pct)} label={`السبب المؤكد ضمن أول 3 (${d.quality.top3} من ${d.quality.total})`} /><Stat n={d.quality.audit_pending} label="تنتظر التدقيق" hot={d.quality.audit_pending > 0} /><Stat n={d.quality.wrong_reports} label="بلاغات تشخيص خاطئ" /></div>
        {d.quality.total > 0 && <div className="cards">{GROUPS.map(([g, label]) => <div key={g} className="stack"><h3>{label}</h3><div className="bars">{d.quality.by[g].slice(0, 8).map((x: any) => <div className="bar" key={x.key}><span>{({ text: "وصف", audio: "صوت", image: "صورة", code: "رمز OBD" } as any)[x.key] ?? x.key}</span><span className="track"><i style={{ width: `${(100 * x.hits) / x.total}%` }} /></span><span>{x.hits}/{x.total}</span></div>)}</div></div>)}</div>}</section>
      <section className="stack"><h2>السوق</h2><div className="stats"><Stat n={d.market.active_offers} label="عروض نشطة" /><Stat n={pct(d.market.fresh_pct)} label="عروض مؤكدة حديثاً" /><Stat n={pct(d.market.availability_pct)} label="توفر القطعة عند الطلب" /><Stat n={d.market.completed_orders} label="طلبات مكتملة" /><Stat n={pct(d.market.return_pct)} label="نسبة الإرجاع" /><Stat n={d.market.mismatch} label="حالات عدم توافق" /><Stat n={d.market.quote_requests} label="طلبات أسعار" /></div></section>
      <section className="stack"><h2>الشركاء والمستخدمون</h2><div className="stats"><Stat n={d.partners.merchants} label="تجار معتمدون" /><Stat n={d.partners.workshops} label="ورش معتمدة" /><Stat n={d.partners.pending} label="تنتظر الاعتماد" hot={d.partners.pending > 0} /><Stat n={d.partners.paying} label="اشتراكات سارية" /><Stat n={d.partners.expiring} label="تنتهي خلال 14 يوماً" /><Stat n={d.users.total} label={`مستخدمون، منهم ${d.users.new} جديد`} /><Stat n={d.complaints.open} label={`بلاغات مفتوحة، منها ${d.complaints.safety_open} سلامة`} hot={d.complaints.safety_open > 0} /></div></section>
      <section className="stack"><h2>الإيرادات</h2><div className="stats"><Stat n={money(d.revenue.parts_commission)} label="عمولات القطع" /><Stat n={money(d.revenue.booking_commission)} label="عمولات الحجوزات" /><Stat n={money(d.revenue.subscriptions_monthly)} label="اشتراكات شهرية سارية" /></div><div className="row"><a className="btn small ghost" href="/api/admin/revenue.csv">نزّل كشف العمولات</a><a className="btn small ghost" href="/api/admin/dataset">نزّل بيانات التقييم المدققة</a></div></section>
    </>}</Show></div>;
}

function Filter({ value, set, options }: { value: string; set: (v: string) => void; options: [string, string][] }) {
  return <div className="choices">{options.map(([k, l]) => <button key={k} aria-pressed={k === value} onClick={() => set(k)}>{l}</button>)}</div>;
}

function Businesses() {
  const [status, setStatus] = useState("pending");
  const s = useApi<any[]>(`/admin/businesses?status=${status}`);
  const [act, setAct] = useState<{ b: any; to: string } | null>(null);
  const [plan, setPlan] = useState<any>(null);
  const patch = (id: number, json: object) => api(`/admin/businesses/${id}`, { method: "PATCH", json }).then(s.reload);
  return <div className="stack"><Filter value={status} set={setStatus} options={[["pending", "تنتظر الاعتماد"], ["approved", "معتمدة"], ["suspended", "موقوفة"], ["rejected", "مرفوضة"]]} />
    <Show s={s} empty="لا توجد أنشطة في هذه القائمة">{(d) => <ul className="list">{d.map((b) => <li key={b.id}>
      <div className="row"><h3>{b.name}</h3><Badge>{KIND[b.kind]}</Badge><Demo on={b.is_demo} /></div>
      <p>{[b.city, b.area, b.address].filter(Boolean).join("، ")}. هاتف <span dir="ltr">{b.phone}</span>. المسؤول: {b.owner.name} <span dir="ltr">{b.owner.phone}</span></p>
      {b.description && <p className="pre muted">{b.description}</p>}{b.status_note && <p className="note plain">{b.status_note}</p>}
      <p className="muted">{b.plan_until ? `الاشتراك ${money(b.plan_fee)} حتى ${date(b.plan_until)}` : "بلا اشتراك"}{b.kind !== "workshop" && `. ربط الأنظمة ${b.api_allowed ? "مسموح" : "غير مسموح"}`}</p>
      <div className="row">{b.status !== "approved" && <Action done="اعتُمد النشاط" run={() => patch(b.id, { status: "approved" })}>اعتمد</Action>}{b.status === "pending" && <button className="btn small danger" onClick={() => setAct({ b, to: "rejected" })}>ارفض</button>}{b.status === "approved" && <button className="btn small danger" onClick={() => setAct({ b, to: "suspended" })}>أوقف</button>}<button className="btn small ghost" onClick={() => setPlan(b)}>الاشتراك</button>{b.kind !== "workshop" && <Action className="btn small ghost" run={() => patch(b.id, { api_allowed: !b.api_allowed })}>{b.api_allowed ? "امنع ربط الأنظمة" : "اسمح بربط الأنظمة"}</Action>}</div></li>)}</ul>}</Show>
    <Modal title={act?.to === "rejected" ? "رفض النشاط" : "إيقاف النشاط"} open={!!act} onClose={() => setAct(null)}>{act && <Form submit="أرسل القرار" onSubmit={async (f) => { await patch(act.b.id, { status: act.to, note: f.note }); setAct(null); }}><Field label="السبب" hint="يصل إلى صاحب النشاط"><textarea name="note" required rows={3} maxLength={300} /></Field></Form>}</Modal>
    <Modal title={`اشتراك ${plan?.name ?? ""}`} open={!!plan} onClose={() => setPlan(null)}>{plan && <Form submit="احفظ الاشتراك" onSubmit={async (f) => { await patch(plan.id, { plan_fee: f.plan_fee || null, plan_until: f.plan_until || null }); setPlan(null); }}><Field label="الرسوم الشهرية (د.ل)" hint={plan.kind === "workshop" ? "النطاق المقترح 150 - 300" : "النطاق المقترح 100 - 200"}><input name="plan_fee" type="number" min={0} step="0.01" defaultValue={plan.plan_fee ?? ""} /></Field><Field label="ساري حتى"><input name="plan_until" type="date" defaultValue={plan.plan_until ?? ""} /></Field></Form>}</Modal></div>;
}

function Catalog() {
  const { meta } = useApp();
  const [status, setStatus] = useState("pending");
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const s = useApi<any[]>(`/admin/parts?status=${status}&q=${encodeURIComponent(q)}`);
  const [edit, setEdit] = useState<any>(null);
  const [merge, setMerge] = useState<any>(null);
  const [model, setModel] = useState(false);
  return <div className="stack"><div className="row"><button className="btn small" onClick={() => setEdit({ local_names: [], alt_numbers: [], fitments: [], status: "approved" })}>أضف قطعة</button><button className="btn small ghost" onClick={() => setModel(true)}>أضف موديل سيارة</button></div>
    <Filter value={status} set={setStatus} options={[["pending", "تنتظر المراجعة"], ["approved", "معتمدة"], ["rejected", "مرفوضة"]]} />
    <form className="search" onSubmit={(e) => { e.preventDefault(); setQ(text); }}><input aria-label="بحث في الكتالوج" placeholder="الاسم أو الرقم" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn small">ابحث</button></form>
    <Show s={s} empty="لا توجد قطع في هذه القائمة">{(d) => <ul className="list">{d.map((p) => <li key={p.id}><div className="row"><h3>{p.name_ar}</h3>{p.oem_number && <code>{p.oem_number}</code>}<Demo on={p.is_demo} /></div>
      <p className="muted">رقم الكتالوج {p.id}، {meta?.categories[p.category]}، {p.manufacturer ?? "بلا شركة مصنعة"}، المصدر: {p.source}</p><p>{p.fitments.length ? p.fitments.map((f: any) => `${f.model} ${f.year_from}-${f.year_to}`).join("، ") : "لا يوجد توافق مسجل"}</p>
      <div className="row"><button className="btn small" onClick={() => setEdit(p)}>{p.status === "pending" ? "راجع واعتمد" : "عدّل"}</button>{p.status !== "approved" || <Link className="btn small ghost" href={`/parts/${p.id}`}>افتح الصفحة</Link>}<button className="btn small ghost" onClick={() => setMerge(p)}>ادمج مع قطعة أخرى</button></div></li>)}</ul>}</Show>
    <Modal title={edit?.id ? "مراجعة القطعة" : "قطعة جديدة"} open={!!edit} onClose={() => setEdit(null)}>{edit && <PartForm part={edit} onDone={() => { setEdit(null); s.reload(); }} />}</Modal>
    <Modal title="دمج قطعة مكررة" open={!!merge} onClose={() => setMerge(null)}>{merge && <Form submit="ادمج" onSubmit={async (f) => { await api(`/admin/parts/${merge.id}/merge`, { json: { into: +f.into } }); setMerge(null); s.reload(); }}><p>تنتقل عروض «{merge.name_ar}» وأرقامها إلى القطعة المختارة، ثم تُحذف نهائياً.</p><Field label="رقم القطعة الهدف في الكتالوج"><input name="into" type="number" min={1} required /></Field></Form>}</Modal>
    <Modal title="موديل جديد" open={model} onClose={() => setModel(false)}><ModelForm onDone={() => setModel(false)} /></Modal></div>;
}

function ModelForm({ onDone }: { onDone: () => void }) {
  const { data: makes } = useApi<any[]>("/catalog/makes");
  const { toast } = useApp();
  const [make, setMake] = useState("");
  if (!makes) return <Loading />;
  return <Form submit="أضف الموديل" onSubmit={async (f) => { await api("/admin/catalog/models", { json: { make_id: make && make !== "new" ? +make : null, make_ar: f.make_ar ?? null, make_en: f.make_en ?? null, name_ar: f.name_ar, name_en: f.name_en } }); toast("أُضيف الموديل"); onDone(); }}>
    <Field label="الشركة"><select required value={make} onChange={(e) => setMake(e.target.value)}><option value="" disabled>اختر الشركة</option>{makes.map((m) => <option key={m.id} value={m.id}>{m.name_ar}</option>)}<option value="new">شركة جديدة</option></select></Field>
    {make === "new" && <div className="grid-fields"><Field label="الشركة بالعربية"><input name="make_ar" required maxLength={60} /></Field><Field label="الشركة بالإنجليزية"><input name="make_en" dir="ltr" required maxLength={60} /></Field></div>}
    <div className="grid-fields"><Field label="الموديل بالعربية"><input name="name_ar" required maxLength={60} /></Field><Field label="الموديل بالإنجليزية"><input name="name_en" dir="ltr" required maxLength={60} /></Field></div></Form>;
}

const split = (v: string) => v.split(/[،,\n]/).map((x) => x.trim()).filter(Boolean);
function PartForm({ part, onDone }: { part: any; onDone: () => void }) {
  const { meta } = useApp();
  const { data: makes } = useApi<any[]>("/catalog/makes");
  const [fits, setFits] = useState<any[]>(part.fitments.map(({ model: _, ...f }: any) => f));
  if (!meta || !makes) return <Loading />;
  const set = (i: number, c: object) => setFits((l) => l.map((f, j) => (i === j ? { ...f, ...c } : f)));
  return <Form submit="احفظ" onSubmit={async (f) => {
    const json = { category: f.category, part_type: f.part_type || null, name_ar: f.name_ar, name_en: f.name_en || null, local_names: split(f.local_names), manufacturer: f.manufacturer || null, oem_number: f.oem_number || null, alt_numbers: split(f.alt_numbers), description: f.description || null, source: f.source, source_version: f.source_version || null, status: f.status, fitments: fits.map((x) => ({ ...x, engine: x.engine || null, trim: x.trim || null })) };
    await api(part.id ? `/admin/parts/${part.id}` : "/admin/parts", { method: part.id ? "PUT" : "POST", json });
    onDone();
  }}>
    <div className="grid-fields"><Field label="الاسم بالعربية"><input name="name_ar" required minLength={2} maxLength={120} defaultValue={part.name_ar} /></Field><Field label="الاسم بالإنجليزية"><input name="name_en" dir="ltr" maxLength={120} defaultValue={part.name_en ?? ""} /></Field><Field label="الفئة"><select name="category" required defaultValue={part.category ?? ""}><option value="" disabled>اختر الفئة</option>{Object.entries(meta.categories).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="النوع في الكشف"><select name="part_type" defaultValue={part.part_type ?? ""}><option value="">غير مرتبط</option>{Object.entries(meta.part_types).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field><Field label="الشركة المصنعة"><input name="manufacturer" maxLength={80} defaultValue={part.manufacturer ?? ""} /></Field><Field label="رقم OEM"><input name="oem_number" dir="ltr" maxLength={60} defaultValue={part.oem_number ?? ""} /></Field></div>
    <Field label="أسماء متداولة" hint="افصل بينها بفاصلة"><input name="local_names" defaultValue={part.local_names.join("، ")} /></Field><Field label="أرقام بديلة"><input name="alt_numbers" dir="ltr" defaultValue={part.alt_numbers.join(", ")} /></Field><Field label="وصف"><textarea name="description" rows={2} maxLength={2000} defaultValue={part.description ?? ""} /></Field>
    <div className="grid-fields"><Field label="مصدر البيانات"><input name="source" required minLength={3} maxLength={120} defaultValue={part.source ?? ""} /></Field><Field label="إصدار المصدر"><input name="source_version" maxLength={40} defaultValue={part.source_version ?? ""} /></Field><Field label="القرار"><select name="status" defaultValue={part.status === "pending" ? "approved" : part.status}><option value="approved">معتمدة</option><option value="pending">تبقى للمراجعة</option><option value="rejected">مرفوضة</option></select></Field></div>
    <h3>التوافق مع السيارات</h3>
    {fits.map((f, i) => <div key={i} className="panel mist"><div className="grid-fields"><Field label="السيارة"><select required value={f.model_id ?? ""} onChange={(e) => set(i, { model_id: +e.target.value })}><option value="" disabled>اختر</option>{makes.map((m) => <optgroup key={m.id} label={m.name_ar}>{m.models.map((x: any) => <option key={x.id} value={x.id}>{x.name_ar}</option>)}</optgroup>)}</select></Field><Field label="من سنة"><input type="number" required min={1980} max={2030} value={f.year_from ?? ""} onChange={(e) => set(i, { year_from: +e.target.value })} /></Field><Field label="إلى سنة"><input type="number" required min={1980} max={2030} value={f.year_to ?? ""} onChange={(e) => set(i, { year_to: +e.target.value })} /></Field><Field label="المحرك"><input value={f.engine ?? ""} maxLength={30} onChange={(e) => set(i, { engine: e.target.value })} /></Field><Field label="مصدر التوافق"><input required minLength={3} maxLength={120} value={f.source ?? ""} onChange={(e) => set(i, { source: e.target.value })} /></Field></div><div className="row apart"><label className="check"><input type="checkbox" checked={!!f.confirmed} onChange={(e) => set(i, { confirmed: e.target.checked })} /><span>توافق موثق من المصدر</span></label><button type="button" className="link" onClick={() => setFits((l) => l.filter((_, j) => j !== i))}>احذفه</button></div></div>)}
    <div><button type="button" className="btn small ghost" onClick={() => setFits((l) => [...l, { confirmed: false }])}>أضف سيارة متوافقة</button></div>
  </Form>;
}

function Offers() {
  const s = useApi<any[]>("/admin/offers");
  const patch = (id: number, json: object) => api(`/admin/offers/${id}`, { method: "PATCH", json }).then(s.reload);
  return <Show s={s} empty="لا توجد عروض">{(d) => <div className="table-wrap stackable"><table><thead><tr><th>القطعة</th><th>التاجر</th><th>السعر</th><th>آخر تأكيد</th><th></th></tr></thead><tbody>{d.map((o) => <tr key={o.id}><td data-label="القطعة"><div>{o.part_name}<div className="muted">{CONDITIONS[o.condition]}</div></div></td><td data-label="التاجر">{o.business.name}</td><td data-label="السعر"><span className="price">{money(o.price)}</span></td><td data-label="آخر تأكيد">{ago(o.confirmed_at)}</td><td><div className="row">{o.sponsored && <Badge kind="info">ممول</Badge>}{o.status === "blocked" && <Badge kind="bad">موقوف</Badge>}<Action className="link" run={() => patch(o.id, { sponsored: !o.sponsored })}>{o.sponsored ? "ألغِ التمويل" : "اجعله ممولاً"}</Action><Action className="link" confirm={o.status === "blocked" ? undefined : "إيقاف هذا العرض وإبلاغ التاجر؟"} run={() => patch(o.id, { status: o.status === "blocked" ? "active" : "blocked" })}>{o.status === "blocked" ? "أعد تفعيله" : "أوقفه"}</Action></div></td></tr>)}</tbody></table></div>}</Show>;
}

function Cases() {
  const { meta } = useApp();
  const [view, setView] = useState("pending");
  const s = useApi<any[]>(`/admin/cases?view=${view}`);
  const audit = (id: string, json: object) => api(`/admin/cases/${id}/audit`, { json }).then(s.reload);
  return <div className="stack"><Filter value={view} set={setView} options={[["pending", "نتائج تنتظر التدقيق"], ["danger", "حالات عاجلة"], ["accepted", "مقبولة"]]} />
    <Show s={s} empty="لا توجد حالات">{(d) => <ul className="list">{d.map((c) => <li key={c.id}><div className="row apart"><h3>{c.vehicle.label}</h3><span className="muted">{ago(c.created_at)}</span></div>
      {c.urgency && c.urgency !== "normal" && <div><Badge kind={c.urgency === "stop" ? "bad" : "warn"}>{URGENCY[c.urgency]}</Badge></div>}{c.description && <p className="pre">{c.description}</p>}
      {c.report && <p>المقترح: {c.report.causes.slice(0, 3).map((x: any) => x.name).join("، ") || "لا ترجيح"}</p>}{c.confirmed_cause_name && <p>السبب المؤكد: <b>{c.confirmed_cause_name}</b></p>}<p className="muted">{c.consent_training ? "وافق على استخدام الحالة في التحسين" : "لم يوافق على استخدام الحالة في التحسين، وتُستخدم لقياس الدقة فقط"}</p>
      {c.audit_status === "pending" && <Form className="row" submit="اقبل النتيجة" onSubmit={(f) => audit(c.id, { accept: true, cause: f.cause })}><select name="cause" aria-label="السبب بعد التدقيق" style={{ width: "auto", maxWidth: "100%" }} defaultValue={c.confirmed_cause}>{Object.entries(meta?.causes ?? {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}<option value="other">سبب آخر</option></select><Action className="btn danger" run={() => audit(c.id, { accept: false })}>ارفضها</Action></Form>}</li>)}</ul>}</Show></div>;
}

const TARGET: Record<string, string> = { offer: "عرض", business: "نشاط", case: "كشف", order: "طلب", booking: "حجز" };
function Reports() {
  const [status, setStatus] = useState("open");
  const s = useApi<any[]>(`/admin/reports?status=${status}`);
  const [r, setR] = useState<any>(null);
  return <div className="stack"><Filter value={status} set={setStatus} options={[["open", "مفتوحة"], ["resolved", "عولجت"], ["dismissed", "أُغلقت"]]} />
    <Show s={s} empty="لا توجد بلاغات">{(d) => <ul className="list">{d.map((x) => <li key={x.id}><div className="row apart"><div className="row"><h3>{REPORT_KINDS[x.kind]}</h3>{x.kind === "safety" && <Badge kind="bad">أولوية</Badge>}</div><span className="muted">{ago(x.created_at)}</span></div><p className="pre">{x.text}</p><p className="muted">{TARGET[x.target_type]} {x.target_type === "business" ? <Link href={`/business/${x.target_id}`}>{x.target_id}</Link> : x.target_id}</p>{x.resolution ? <p className="note plain">{x.resolution}</p> : <div><button className="btn small" onClick={() => setR(x)}>عالج البلاغ</button></div>}</li>)}</ul>}</Show>
    <Modal title="معالجة البلاغ" open={!!r} onClose={() => setR(null)}>{r && <Form submit="احفظ وأبلغ صاحبه" onSubmit={async (f) => { await api(`/admin/reports/${r.id}`, { method: "PATCH", json: f }); setR(null); s.reload(); }}><Field label="القرار"><select name="status"><option value="resolved">عولج</option><option value="dismissed">لا يستدعي إجراء</option></select></Field><Field label="الرد"><textarea name="resolution" required minLength={3} maxLength={1000} rows={3} /></Field></Form>}</Modal></div>;
}

function Users() {
  const { user, toast } = useApp();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [temp, setTemp] = useState("");
  const s = useApi(`/admin/users?q=${encodeURIComponent(query)}&page=${page}`);
  const patch = (id: number, json: object) => api(`/admin/users/${id}`, { method: "PATCH", json }).then(s.reload);
  return <div className="stack"><form className="search" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q); }}><input aria-label="بحث عن مستخدم" placeholder="الاسم أو الهاتف" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn small">ابحث</button></form>
    <Show s={s}>{(d: any) => <><div className="table-wrap stackable"><table><thead><tr><th>الاسم</th><th>الهاتف</th><th>النوع</th><th>التسجيل</th><th></th></tr></thead><tbody>{d.items.map((u: any) => <tr key={u.id}><td data-label="الاسم">{u.name}</td><td data-label="الهاتف"><span dir="ltr">{u.phone}</span></td><td data-label="النوع">{KIND[u.role]}</td><td data-label="التسجيل">{date(u.created_at)}</td><td>{u.id !== user?.id && <div className="row">{u.status === "suspended" && <Badge kind="bad">موقوف</Badge>}<Action className="link" confirm={u.status === "active" ? `إيقاف حساب ${u.name}؟` : undefined} run={() => patch(u.id, { status: u.status === "active" ? "suspended" : "active" })}>{u.status === "active" ? "أوقف" : "فعّل"}</Action><Action className="link" confirm={`إصدار كلمة مرور مؤقتة لحساب ${u.name}؟ تأكد من هوية صاحب الحساب أولاً.`} run={async () => setTemp((await api(`/admin/users/${u.id}/reset-password`, { method: "POST" })).password)}>كلمة مرور مؤقتة</Action>{u.role === "customer" && <Action className="link" confirm={`منح ${u.name} صلاحيات الإدارة كاملة؟`} run={() => patch(u.id, { role: "admin" })}>اجعله مديراً</Action>}</div>}</td></tr>)}</tbody></table></div>
      <div className="row"><button className="btn small ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>السابق</button><span>{d.total} مستخدم</span><button className="btn small ghost" disabled={page * 50 >= d.total} onClick={() => setPage(page + 1)}>التالي</button></div></>}</Show>
    <Modal title="كلمة المرور المؤقتة" open={!!temp} onClose={() => setTemp("")}><p>سلّمها لصاحب الحساب، واطلب منه تغييرها. لن تظهر مرة أخرى.</p><p><code>{temp}</code></p><Action className="btn small ghost" run={async () => { await navigator.clipboard.writeText(temp); toast("نُسخت"); }}>انسخها</Action></Modal></div>;
}

function Settings() {
  const s = useApi("/admin/settings");
  const { toast } = useApp();
  const F: [string, string, string][] = [["offer_stale_days", "طلب تأكيد العرض بعد (يوم)", "يصل تذكير للتاجر"], ["offer_expiry_days", "إخفاء العرض غير المؤكد بعد (يوم)", ""], ["media_ttl_days", "حذف الصور والتسجيلات بعد (يوم)", "يسري على الملفات الجديدة"], ["commission_parts_pct", "عمولة القطع %", "النطاق المقترح 3 - 7"], ["commission_booking_pct", "عمولة الحجوزات %", "النطاق المقترح 5 - 10"]];
  return <Show s={s}>{(d: any) => <Form submit="احفظ الإعدادات" onSubmit={async (f) => { await api("/admin/settings", { method: "PUT", json: f }); toast("حُفظت الإعدادات"); }}><div className="grid-fields">{F.map(([k, l, h]) => <Field key={k} label={l} hint={h}><input name={k} type="number" min={0} required defaultValue={d[k]} /></Field>)}</div></Form>}</Show>;
}

function Audit() {
  const s = useApi<any[]>("/admin/audit");
  return <Show s={s} empty="السجل فارغ">{(d) => <div className="table-wrap"><table><thead><tr><th>الوقت</th><th>المنفذ</th><th>العملية</th><th>الهدف</th><th>التفاصيل</th></tr></thead><tbody>{d.map((a) => <tr key={a.id}><td className="nowrap">{ago(a.created_at)}</td><td>{a.actor ?? "النظام"}</td><td><code>{a.action}</code></td><td>{a.target && <code>{a.target}</code>}</td><td>{a.detail && Object.keys(a.detail).length > 0 && <code>{JSON.stringify(a.detail)}</code>}</td></tr>)}</tbody></table></div>}</Show>;
}
export default function Page() { return <Suspense><Admin /></Suspense>; }
