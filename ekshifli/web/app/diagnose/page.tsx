"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/app";
import { Icon, LightIcon, Pulse } from "@/components/icons";
import { Recorder } from "@/components/recorder";
import { Loading } from "@/components/ui";
import { isReady, useVehicleRef, VehiclePicker } from "@/components/vehicle";
import { api } from "@/lib/api";
import { shrinkImage } from "@/lib/media";

const DRAFT = "ek_draft";

function Diagnose() {
  const { meta, toast } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const [vehicle, setVehicle, loaded] = useVehicleRef();
  const [text, setText] = useState("");
  const [codes, setCodes] = useState("");
  const [lights, setLights] = useState<string[]>([]);
  const [images, setImages] = useState<{ blob: Blob; url: string }[]>([]);
  const [audio, setAudio] = useState<{ blob: Blob; url: string } | null>(null);
  const [consent, setConsent] = useState(false);
  const [training, setTraining] = useState(false);
  const [step, setStep] = useState("");
  const [caseId, setCaseId] = useState<string | null>(null);

  useEffect(() => {
    let draft = "";
    try { draft = localStorage.getItem(DRAFT) ?? ""; } catch { /* تخزين غير متاح */ }
    setText(params.get("text") || draft);
    const focus = params.get("focus");
    if (focus) setTimeout(() => document.getElementById(focus)?.scrollIntoView({ block: "center" }), 300);
  }, [params]);
  useEffect(() => {
    try { localStorage.setItem(DRAFT, text); } catch { /* تخزين غير متاح */ }
  }, [text]);

  const evidence = [text.trim(), codes.trim(), lights.length, images.length, audio].filter(Boolean).length;
  const progress = (isReady(vehicle) ? 0.35 : 0) + (evidence ? 0.4 : 0) + (consent ? 0.25 : 0);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isReady(vehicle)) return toast("حدد الشركة والموديل وسنة الصنع", true);
    if (!evidence) return toast("أضف وصفاً أو صوتاً أو صورة أو رمز عطل", true);
    try {
      let id = caseId;
      if (!id) {
        setStep("جارٍ حفظ المعطيات");
        id = (await api("/cases", { json: { vehicle, description: text, codes: codes.split(/[\s,،]+/).filter(Boolean), lights, consent_processing: consent, consent_training: training } })).id as string;
        setCaseId(id);
      }
      const files: [string, Blob, () => void][] = [
        ...(audio ? [["audio", audio.blob, () => setAudio(null)] as [string, Blob, () => void]] : []),
        ...images.map((x) => ["image", x.blob, () => setImages((l) => l.filter((y) => y !== x))] as [string, Blob, () => void]),
      ];
      for (const [i, [kind, blob, done]] of files.entries()) {
        setStep(`جارٍ رفع الملف ${i + 1} من ${files.length}`);
        const form = new FormData();
        form.set("kind", kind);
        form.set("file", blob, kind === "audio" ? "sound.wav" : "photo.jpg");
        await api(`/cases/${id}/media`, { form });
        done(); // إعادة المحاولة بعد انقطاع لا ترفع ما وصل من قبل
      }
      setStep("جارٍ تحليل الأعراض");
      await api(`/cases/${id}/analyze`, { method: "POST" });
      try { localStorage.removeItem(DRAFT); } catch { /* تخزين غير متاح */ }
      router.push(`/cases/${id}`);
    } catch (err) {
      toast((err as Error).message, true);
      setStep("");
    }
  }

  if (!meta || !loaded) return <div className="narrow page"><Loading /></div>;
  return (
    <form className="narrow page stack big" onSubmit={submit}>
      <div className="stack">
        <h1>اكشف على سيارتك</h1>
        <p className="muted">أوقف السيارة في مكان آمن قبل التسجيل أو التصوير.</p>
        <Pulse progress={progress} />
      </div>

      <section className="stack">
        <h2>السيارة</h2>
        <VehiclePicker value={vehicle} onChange={setVehicle} />
      </section>

      <fieldset disabled={!!caseId} className="stack big" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <section className="evidence" id="text">
          <h2><Icon name="text" /> احكي شن صاير</h2>
          <textarea aria-label="وصف المشكلة" rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder="متى يظهر العارض، ومن وين، وهل يتغير مع السرعة أو الفرامل؟" />
        </section>
        <section className="evidence" id="image">
          <h2><Icon name="camera" /> لمبات العدادات والصور</h2>
          <p className="muted">اضغط على اللمبة المضيئة عندك.</p>
          <div className="cluster">
            {Object.entries(meta.lights).map(([k, l]) => (
              <button type="button" key={k} className={l.color} aria-pressed={lights.includes(k)} onClick={() => setLights((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))}>
                <LightIcon name={k} />{l.name}
              </button>
            ))}
          </div>
          <div className="thumbs">
            {images.map((x) => (
              <div className="thumb" key={x.url}>
                <img src={x.url} alt="صورة مرفقة" />
                <button type="button" className="icon-btn" aria-label="حذف الصورة" onClick={() => setImages((l) => l.filter((y) => y !== x))}><Icon name="close" /></button>
              </div>
            ))}
          </div>
          <div className="row">
            <label className="btn small ghost"><Icon name="camera" /> أضف صورة
              <input type="file" accept="image/*" multiple hidden onChange={async (e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                const list = await Promise.all(files.slice(0, 4 - images.length).map(shrinkImage));
                setImages((l) => [...l, ...list.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))].slice(0, 4));
              }} />
            </label>
            <span className="hint">{meta.ai ? "نتعرف على الرموز الظاهرة في الصورة آلياً." : "الصورة تُحفظ مع الحالة ليراها الفني. التعرف الآلي على الصور غير مفعل حالياً، فاختر اللمبات بنفسك."}</span>
          </div>
        </section>
        <section className="evidence" id="audio">
          <h2><Icon name="mic" /> صوت السيارة <span className="badge warn">تجريبي</span></h2>
          <p className="muted">سجّل من 5 إلى 15 ثانية والهاتف قريب من مصدر الصوت. نفحص جودة التسجيل وخصائصه، ونسألك عن وصف الصوت.</p>
          {audio ? (
            <div className="row"><audio controls src={audio.url} /><button type="button" className="link" onClick={() => setAudio(null)}>حذف التسجيل</button></div>
          ) : <Recorder onDone={(blob) => setAudio({ blob, url: URL.createObjectURL(blob) })} onError={(m) => toast(m, true)} />}
        </section>
        <section className="evidence" id="code">
          <h2><Icon name="code" /> رمز العطل من جهاز الفحص</h2>
          <input dir="ltr" aria-label="رموز الأعطال" placeholder="P0301 P0420" maxLength={80} value={codes} onChange={(e) => setCodes(e.target.value.toUpperCase())} />
        </section>
        <section className="evidence">
          <label className="check"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>أوافق على معالجة بيانات هذه الحالة لإصدار التقرير{meta.ai && "، ومنها إرسال الوصف والصور دون اسمي أو رقمي إلى مزود ذكاء اصطناعي خارجي"}. تُحذف الصور والتسجيلات تلقائياً بعد مدة محددة، ويمكنني حذفها قبلها.</span></label>
          <label className="check"><input type="checkbox" checked={training} onChange={(e) => setTraining(e.target.checked)} />
            <span>أسمح باستخدام الأعراض والنتيجة دون هويتي لتحسين دقة الكشف. هذا اختياري ويمكنني إلغاؤه لاحقاً.</span></label>
        </section>
      </fieldset>
      <button className="btn" disabled={!!step}>{step || (caseId ? "أكمل الكشف" : "اكشف")}</button>
    </form>
  );
}

export default function Page() {
  return <Suspense><Diagnose /></Suspense>;
}
