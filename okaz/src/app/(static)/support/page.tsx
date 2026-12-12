import { guest } from "@/server/db";
import { getSettings } from "@/server/services/settings";
export const metadata = { title: "الدعم والمساعدة" };
const FAQ = [
  ["هل التبادل مجاني؟", "نعم، نشر العروض وإرسالها وإتمام التبادل مجاني. الخدمات الإضافية فقط مدفوعة."],
  ["هل يحتفظ عكاظ بأموالي؟", "لا. لا توجد محفظة ولا أرصدة. أي فرق نقدي يُدفع مباشرة بين الطرفين."],
  ["لم يصلني رمز التحقق", "انتظر دقيقة ثم اطلب رمزاً جديداً. يمكنك المحاولة 5 مرات لكل رمز."],
  ["الطرف الآخر لم يلتزم", "افتح نزاعاً من صفحة العملية قبل تأكيد الاستلام، وسيراجعه فريقنا."],
  ["كيف أحصل على شارة متجر موثق؟", "من «متجري» أدخل رقم السجل التجاري واطلب التوثيق. تُمنح الشارة بعد مراجعة إدارية."],
];
export default async function Support() {
  const s = await guest((q) => getSettings(q));
  return (
    <>
      <h1 className="text-3xl font-bold text-emerald-deep">الدعم والمساعدة</h1>
      <div className="space-y-2">{FAQ.map(([q, a]) => <details key={q} className="rounded-xl bg-white p-4 shadow-card"><summary className="cursor-pointer font-bold">{q}</summary><p className="mt-2 text-sm">{a}</p></details>)}</div>
      <div id="report" className="rounded-2xl bg-brand-50 p-5"><h2 className="font-bold">تواصل معنا / الإبلاغ عن مشكلة</h2>
        {s.support_email && <p>البريد: <a className="text-brand underline" href={`mailto:${s.support_email}`} dir="ltr">{s.support_email}</a></p>}
        {s.support_phone && <p>الهاتف: <span dir="ltr">{s.support_phone}</span></p>}</div>
    </>
  );
}
