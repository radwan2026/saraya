"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon, Pulse } from "@/components/icons";

const PHRASES = ["تطلع صفارة أول ما نشغلها", "السيارة ترجف وهي واقفة", "تسخن في الزحمة", "ما تبيش تولع"];
const METHODS = [["audio", "سجّل صوت", "mic"], ["image", "صوّر العدادات", "camera"], ["code", "اكتب رمز OBD", "code"]];

export default function Home() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  return (
    <>
      <section className="hero">
        <div className="wrap hero-in">
          <h1>سيارتك تحكي... واكشفلي يفهمها</h1>
          <p className="lead">احكي شن صاير بكلامك العادي. نرتب لك الأسباب المحتملة، ونوضح ليش، ثم نوصلك للقطعة أو الورشة في مدينتك.</p>
          <form className="ask" onSubmit={(e) => { e.preventDefault(); router.push(`/diagnose?text=${encodeURIComponent(text)}`); }}>
            <textarea aria-label="وصف المشكلة" placeholder="مثال: صوت صفير من ناحية المحرك أول ما نشغلها الصبح" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
            <div className="row">
              <div className="methods">
                {METHODS.map(([m, label, icon]) => <Link key={m} href={`/diagnose?focus=${m}`}><Icon name={icon} /> {label}</Link>)}
              </div>
              <button className="btn">ابدأ الكشف</button>
            </div>
          </form>
          <div className="phrases">
            <span>ناس تكتب:</span>
            {PHRASES.map((p) => <button key={p} type="button" onClick={() => setText(p)}>{p}</button>)}
          </div>
        </div>
        <Pulse className="draw" />
      </section>

      <section className="band">
        <div className="wrap split">
          <div className="stack">
            <h2>تقرير تفهمه قبل ما تدفع</h2>
            <p>كل سبب محتمل معه ما يدعمه وما يضعفه، والفحص المطلوب للتأكد منه. القطع تظهر كمرشحات للفحص، لا كأوامر شراء.</p>
            <p>إذا ظهرت إشارة خطر مثل ضعف الفرامل أو ضغط الزيت، يتوقف اقتراح القطع ونوجهك إلى مختص.</p>
          </div>
          <div className="sample">
            <div className="row apart"><h3>هيونداي إلنترا 2015، محرك 1.6</h3><span className="badge demo">مثال افتراضي</span></div>
            <p>الشكوى: صوت صفير عند بدء التشغيل صباحاً.</p>
            <div className="table-wrap">
              <table>
                <thead><tr><th>الاحتمال</th><th>سبب الاشتباه</th><th>الإجراء التالي</th></tr></thead>
                <tbody>
                  <tr><td>سير الملحقات</td><td>قد يرتبط الصفير بحالة السير أو انزلاقه</td><td>فحص لدى فني</td></tr>
                  <tr><td>شداد السير</td><td>قد يصدر الصوت من منظومة الشد</td><td>التحقق أثناء الفحص</td></tr>
                  <tr><td>إحدى البكرات</td><td>مصدر آخر محتمل للصوت</td><td>تحديد مصدر الصوت فنياً</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <section className="band mist">
        <div className="wrap stack">
          <h2>تعرف القطعة اللي تبيها؟</h2>
          <p>ابحث بالاسم المتداول أو العربي أو الإنجليزي أو برقم القطعة، وقارن عروض التجار المسجلين.</p>
          <form className="search" onSubmit={(e) => { e.preventDefault(); router.push(`/parts?q=${encodeURIComponent(q)}`); }}>
            <input aria-label="بحث عن قطعة" value={q} onChange={(e) => setQ(e.target.value)} placeholder="بواجي، فحمات، سير الدينمو، رقم OEM" />
            <button className="btn">ابحث</button>
          </form>
        </div>
      </section>

      <section className="band">
        <div className="wrap partners">
          <div><h2>عندك محل قطع؟</h2><p>ارفع مخزونك من ملف Excel، واستقبل طلبات عروض السعر من مدينتك.</p><Link href="/register?role=merchant">سجّل محلك</Link></div>
          <div><h2>عندك ورشة؟</h2><p>يوصلك العميل بتفاصيل الشكوى قبل ما يدخل الورشة، بعد موافقته.</p><Link href="/register?role=workshop">سجّل ورشتك</Link></div>
          <div><h2>مورد أو موزع؟</h2><p>اعرض كتالوج الجملة على التجار المعتمدين، يدوياً أو بربط نظامك.</p><Link href="/register?role=supplier">سجّل كمورد</Link></div>
        </div>
      </section>
    </>
  );
}
