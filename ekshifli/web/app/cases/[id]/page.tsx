"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/app";
import { Icon, Pulse } from "@/components/icons";
import { Action, Badge, Empty, ErrorBox, Field, Form, Loading, LoginPrompt, Modal, ReportButton } from "@/components/ui";
import { api, useApi } from "@/lib/api";
import { date, FIT, money, URGENCY } from "@/lib/format";

const LEVEL: Record<string, [string, string]> = { first: ["افحصه أولاً", "warn"], possible: ["احتمال قائم", "info"], less: ["احتمال أقل", ""] };
const SUFFICIENCY: Record<string, string> = {
  enough: "المعطيات كافية لترتيب مبدئي.", limited: "المعطيات محدودة، والترتيب قد يتغير مع معلومات أكثر.", insufficient: "المعطيات غير كافية لترجيح سبب.",
};

export default function CasePage() {
  const { id } = useParams<{ id: string }>();
  const { data: c, error, reload, setData } = useApi(`/cases/${id}`);
  if (error) return <div className="narrow page"><ErrorBox error={error} retry={reload} /></div>;
  if (!c) return <div className="narrow page"><Loading /></div>;
  return c.report ? <Report c={c} set={setData} /> : <Chat c={c} set={setData} />;
}

function Chat({ c, set }: { c: any; set: (c: any) => void }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const answered = c.messages.filter((m: any) => m.from === "user").length;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [c.messages.length]);

  async function send(path: string, json?: unknown) {
    setBusy(true);
    try {
      set(await api(`/cases/${c.id}/${path}`, { method: "POST", json }));
      setText("");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  if (!c.messages.length) {
    return <div className="narrow page"><Empty title="لم يبدأ تحليل هذه الحالة"><p>توقف الكشف قبل اكتمال رفع الملفات.</p><button className="btn" disabled={busy} onClick={() => send("analyze")}>أكمل بالمعطيات المحفوظة</button></Empty></div>;
  }
  return (
    <div className="narrow page stack">
      <h1>أسئلة قصيرة عن {c.vehicle.make} {c.vehicle.model}</h1>
      <Pulse progress={Math.min(0.95, 0.35 + answered * 0.1)} />
      <MediaNotes media={c.media} />
      <div className="chat" aria-live="polite">
        {c.messages.map((m: any, i: number) => <p key={i} className={`msg pre ${m.from}`}>{m.text}</p>)}
      </div>
      <div className="answer-box">
        {c.question && (
          <div className="choices">
            {c.question.options.map((o: any) => <button key={o.key} disabled={busy} onClick={() => send("answer", { question: c.question.key, answer: o.key })}>{o.label}</button>)}
          </div>
        )}
        <form className="search" onSubmit={(e) => { e.preventDefault(); if (text.trim().length > 1) send("message", { text }); }}>
          <input aria-label="أضف تفصيلاً" placeholder="أو أضف تفصيلاً بكلامك" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
          <button className="btn small ghost" disabled={busy || text.trim().length < 2}>أرسل</button>
        </form>
        <button className="link" style={{ justifySelf: "start" }} disabled={busy} onClick={() => send("finish")}>اعرض التقرير بالمعطيات الحالية</button>
      </div>
      <div ref={end} />
    </div>
  );
}

function MediaNotes({ media }: { media: any[] }) {
  const notes = media.flatMap((m) => m.kind === "audio" ? [`التسجيل: ${m.analysis.message}${m.analysis.band_label ? ` تغلب عليه ${m.analysis.band_label}.` : ""}`]
    : m.analysis.analysed ? [m.analysis.need_another_angle ?? m.analysis.description].filter(Boolean) : []);
  return notes.length ? <div className="note plain">{notes.map((n, i) => <p key={i}>{n}</p>)}</div> : null;
}

function Report({ c, set }: { c: any; set: (c: any) => void }) {
  const r = c.report;
  const router = useRouter();
  const { meta, user } = useApp();
  const [outcome, setOutcome] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const shop = `/workshops?case=${c.id}&specialty=${r.specialties[0]}`;
  const vq = c.vehicle_id ? `vehicle_id=${c.vehicle_id}` : `model_id=${c.vehicle.model_id}&year=${c.vehicle.year}${c.vehicle.engine ? `&engine=${encodeURIComponent(c.vehicle.engine)}` : ""}`;
  return (
    <div className="narrow page stack big">
      <header className="report-head">
        <h1>{r.summary}</h1>
        <p>{c.vehicle.label}. {date(c.created_at)}</p>
        {!r.safety.length && <p>{URGENCY[r.urgency]}. {SUFFICIENCY[r.sufficiency]}</p>}
        <Pulse className="draw" />
      </header>

      {r.safety.length > 0 && (
        <section className="stop" role="alert">
          <h2><Icon name="alert" /> {URGENCY[r.urgency]}</h2>
          {r.safety.map((s: any) => <div key={s.key}><h3>{s.title}</h3><p>{s.advice}</p></div>)}
          <Link className="btn no-print" href={shop}>ابحث عن ورشة الآن</Link>
        </section>
      )}
      <p className="note">هذا ترتيب مبدئي للفحص، وليس تأكيداً للعطل ولا شهادة بأن السيارة آمنة للقيادة.</p>
      <MediaNotes media={c.media} />
      {r.notes.map((n: string) => <p key={n} className="note plain">{n}</p>)}

      {r.causes.length > 0 ? (
        <section className="stack">
          <h2>الأسباب المحتملة للفحص</h2>
          <ol className="cause-list">
            {r.causes.map((x: any) => (
              <li className="cause" key={x.key}>
                <div className="row apart"><h3>{x.name}</h3><Badge kind={LEVEL[x.level][1]}>{LEVEL[x.level][0]}</Badge></div>
                <ul className="why">
                  {x.for.map((t: string) => <li className="for" key={t}>{t}</li>)}
                  {x.against.map((t: string) => <li className="against" key={t}>{t}</li>)}
                </ul>
                <p className="next-step">للتأكد: {x.next}.</p>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <Empty title="ما قدرناش نرجح سبباً"><p>احجز فحصاً لدى ورشة، أو أعد الكشف مع تفاصيل أكثر.</p><div className="row"><Link className="btn" href={shop}>ابحث عن ورشة</Link><Link className="btn ghost" href="/diagnose">كشف جديد</Link></div></Empty>
      )}

      <section className="split" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(16rem, 100%), 1fr))" }}>
        <div className="stack"><h2>على شن اعتمدنا</h2><ul>{r.evidence.map((x: string) => <li key={x}>{x}</li>)}</ul></div>
        {r.missing.length > 0 && <div className="stack"><h2>شن ناقص</h2><ul>{r.missing.map((x: string) => <li key={x}>{x}</li>)}</ul></div>}
      </section>

      <section className="stack">
        <h2>القطع المرشحة للتحقق</h2>
        {r.purchase_blocked ? <p className="note bad">{r.purchase_blocked}</p> : c.parts.length === 0 ? <p>الأسباب المرجحة تحتاج فحصاً أو ضبطاً، ولا ترتبط بقطعة محددة.</p> : (
          <>
            <p className="muted">أكد العطل قبل الشراء.</p>
            <ul className="list">
              {c.parts.map((p: any) => (
                <li key={p.part_type}>
                  <div className="row apart"><h3>{p.name_ar} <span className="muted" dir="ltr">({p.name_en})</span></h3>
                    {p.offers > 0 && <span className="price">{p.price_min === p.price_max ? money(p.price_min) : `${Number(p.price_min)} - ${money(p.price_max)}`}</span>}</div>
                  <p className="muted small-text">تُعرف أيضاً باسم: {p.local_names.join("، ")}</p>
                  {p.confirmed.length ? p.confirmed.map((x: any) => (
                    <p key={x.id}><Link href={`/parts/${x.id}?${vq}`}>{x.name_ar}</Link> {x.oem_number && <code>{x.oem_number}</code>} <Badge kind="ok">{FIT.confirmed[0]}</Badge> {x.is_demo && <Badge kind="demo">بيانات تجريبية</Badge>}</p>
                  )) : <p>الرقم المرجعي غير محدد حتى التأكد من كود المحرك أو رقم الهيكل.</p>}
                  <div className="row no-print">
                    {p.offers > 0 && <Link className="btn small" href={`/parts?part_type=${p.part_type}&${vq}`}>قارن {p.offers} {p.offers > 2 && p.offers < 11 ? "عروض" : "عرض"}</Link>}
                    <Link className="btn small ghost" href={`/requests?tab=quotes&new=${encodeURIComponent(p.name_ar)}&category=${p.category}&case=${c.id}`}>اطلب عرض سعر</Link>
                    {!p.offers && <span className="muted">لا توجد عروض متوافقة مؤكدة حالياً</span>}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {!r.safety.length && r.causes.length > 0 && (
        <section className="panel mist no-print"><h2>أكد العطل عند فني</h2><p>يمكنك إرسال هذا التقرير مع طلب الموعد، حتى يعرف الفني من وين يبدأ.</p><div><Link className="btn" href={shop}>احجز فحصاً</Link></div></section>
      )}

      <section className="stack no-print">
        <h2>نتيجة الفحص</h2>
        {c.confirmed_cause ? <p>السبب المؤكد: <b>{c.confirmed_cause_name ?? "سبب آخر"}</b></p> : !user ? <LoginPrompt text="لحفظ الحالة وتسجيل نتيجة الفحص" /> : (
          <><p>إذا فحصها فني، سجّل السبب الحقيقي. هكذا نقيس دقة الكشف ونحسنها.</p><div><button className="btn small ghost" onClick={() => setOutcome(true)}>سجّل السبب المؤكد</button></div></>
        )}
        {c.media.length > 0 && (
          <div className="stack"><h3>الملفات المرفقة</h3>
            <div className="thumbs">{c.media.map((m: any) => (
              <div key={m.id} className="thumb">
                {m.kind === "image" ? <img src={m.url} alt="صورة مرفقة بالحالة" /> : <audio controls src={m.url} />}
                <Action className="link" confirm="حذف هذا الملف نهائياً؟" run={async () => { await api(`/cases/${c.id}/media/${m.id}`, { method: "DELETE" }); set({ ...c, media: c.media.filter((x: any) => x.id !== m.id) }); }}>حذف</Action>
              </div>))}</div>
            <p className="hint">تُحذف تلقائياً في {date(c.media[0].expires_at)}.</p></div>
        )}
        <label className="check"><input type="checkbox" checked={c.consent_training} onChange={async (e) => set(await api(`/cases/${c.id}`, { method: "PATCH", json: { consent_training: e.target.checked } }))} />
          <span>أسمح باستخدام الأعراض والنتيجة دون هويتي لتحسين الكشف</span></label>
        <div className="row">
          <button className="btn small ghost" onClick={() => window.print()}>اطبع التقرير</button>
          <Action className="btn small danger" confirm="حذف الحالة وملفاتها نهائياً؟" done="حُذفت الحالة" run={async () => { await api(`/cases/${c.id}`, { method: "DELETE" }); router.replace("/cases"); }}>احذف الحالة</Action>
          <ReportButton type="case" id={c.id} kinds={["wrong_diagnosis", "safety", "other"]} />
        </div>
        <p className="hint">إصدار قاعدة المعرفة {r.kb_version}{!r.kb_reviewed && "، وهي مسودة لم يعتمدها مستشار فني بعد"}.</p>
      </section>

      <Modal title="السبب المؤكد بعد الفحص" open={outcome} onClose={() => setOutcome(false)}>
        <Form submit="احفظ النتيجة" onSubmit={async (f) => { set(await api(`/cases/${c.id}/outcome`, { json: f })); setOutcome(false); }}>
          <Field label="السبب">
            <select name="cause" required defaultValue="">
              <option value="" disabled>اختر السبب</option>
              <optgroup label="من التقرير">{r.causes.map((x: any) => <option key={x.key} value={x.key}>{x.name}</option>)}</optgroup>
              <optgroup label="أسباب أخرى">{Object.entries(meta?.causes ?? {}).filter(([k]) => !r.causes.some((x: any) => x.key === k)).map(([k, n]) => <option key={k} value={k}>{n}</option>)}<option value="other">سبب غير موجود في القائمة</option></optgroup>
            </select>
          </Field>
        </Form>
      </Modal>
    </div>
  );
}
