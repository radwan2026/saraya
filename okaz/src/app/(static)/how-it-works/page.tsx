import { Repeat, Coins, CircleDot, Wrench, ShieldCheck, Handshake } from "lucide-react";
import { LinkButton } from "@/components/ui";
export const metadata = { title: "كيف يعمل عكاظ" };
const TYPES = [
  [Repeat, "تبادل مباشر", "منتج مقابل منتج، أو خدمة مقابل منتج. تختار من عروضك ما تقدمه، وصاحب الإعلان يقبل أو يرفض أو يرسل عرضاً مضاداً."],
  [Coins, "تبادل مع فرق نقدي", "إذا اختلفت القيمة، يمكن الاتفاق على فرق نقدي يدفعه أحد الطرفين مباشرة للآخر. عكاظ لا يستلم هذا المبلغ ولا يحتفظ به."],
  [CircleDot, "دائرة عكاظ", "عندما لا يوجد تطابق مباشر، يبحث النظام عن دائرة من 3 أو 4 أشخاص: كل واحد يعطي ما يملكه ويحصل على ما يحتاجه. لا تُنفّذ الدائرة إلا بموافقة الجميع."],
  [Wrench, "المهارات والخدمات", "صيانة، تصميم، دروس، نقل، تصوير... بادل وقتك ومهارتك بما تحتاجه."],
] as const;
const STEPS = ["سجّل بحسابك ووثّق رقم هاتفك", "أضف ما تملكه وحدد ما تحتاجه مقابله", "تصفّح الاقتراحات المتوافقة أو أرسل عرض تبادل", "تفاوض بالمحادثة واتفقا على موعد ومكان", "عاينا الأغراض وأكّدا الاستلام", "قيّم الطرف الآخر لبناء الثقة"];
export default function How() {
  return (
    <>
      <h1 className="text-3xl font-bold text-emerald-deep">كيف يعمل عكاظ؟</h1>
      <p className="text-lg">ما تملكه… قد يكون ما يحتاجه غيرك. عكاظ سوق ليبي للمقايضة يربطك بمن يملك ما تحتاجه ويحتاج ما تملكه.</p>
      <div className="grid gap-4 sm:grid-cols-2">{TYPES.map(([I, t, d]) => (
        <div key={t} className="rounded-2xl bg-white p-5 shadow-card"><I className="mb-2 h-7 w-7 text-brand" /><h2 className="font-bold">{t}</h2><p className="text-sm">{d}</p></div>))}</div>
      <h2 className="pt-4 text-2xl font-bold text-emerald-deep">خطوات التبادل</h2>
      <ol className="space-y-2">{STEPS.map((s, i) => <li key={s} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-card"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gold font-bold text-emerald-deep">{i + 1}</span>{s}</li>)}</ol>
      <div className="rounded-2xl bg-emerald-deep p-6 text-ivory">
        <h2 className="mb-2 flex items-center gap-2 text-xl font-bold"><ShieldCheck className="h-6 w-6 text-gold" />مهم أن تعرف</h2>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>لا توجد محفظة داخلية أو أرصدة، والقيمة التقديرية مجرد مرجع للتفاوض وليست مبلغاً مالياً.</li>
          <li>التبادل الأساسي مجاني ولا توجد عمولة إلزامية.</li>
          <li>قابل الطرف الآخر في مكان عام، وعاين الغرض قبل التأكيد.</li>
          <li>لا تؤكد الاستلام قبل أن تستلم فعلاً. وإن واجهت مشكلة افتح نزاعاً من صفحة العملية.</li>
        </ul>
      </div>
      <div className="flex gap-3"><LinkButton href="/products/new" variant="gold"><Handshake className="h-5 w-5" />أضف أول عرض</LinkButton><LinkButton href="/explore" variant="outline">تصفح السوق</LinkButton></div>
    </>
  );
}
