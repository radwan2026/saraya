import Link from "next/link";
import { Logo } from "@/components/Logo";

export function Footer() {
  const cols: [string, [string, string][]][] = [
    ["عكاظ", [["كيف تعمل عكاظ", "/how-it-works"], ["دائرة عكاظ", "/circles"], ["المتاجر", "/stores"], ["من نحن", "/about"]]],
    ["الدعم", [["مركز المساعدة", "/support"], ["السلع المحظورة", "/prohibited"], ["الإبلاغ عن مشكلة", "/support#report"], ["باقات المتاجر", "/pricing"]]],
    ["السياسات", [["شروط الاستخدام", "/terms"], ["سياسة الخصوصية", "/privacy"]]],
  ];
  return (
    <footer className="mt-16 hidden bg-emerald-deep text-ivory md:block">
      <div className="pattern-okaz">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 md:grid-cols-4">
          <div>
            <div className="inline-block rounded-2xl bg-white px-3 py-2"><Logo /></div>
            <p className="mt-4 text-sm leading-7 text-ivory/80">منصة ليبية للتبادل والمقايضة. ما تملكه… قد يكون ما يحتاجه غيرك.</p>
          </div>
          {cols.map(([title, links]) => (
            <div key={title}>
              <h3 className="mb-3 font-bold text-gold">{title}</h3>
              <ul className="space-y-2 text-sm">{links.map(([l, h]) => <li key={h}><Link className="text-ivory/80 hover:text-white" href={h}>{l}</Link></li>)}</ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 py-4 text-center text-xs text-ivory/60">© {new Date().getFullYear()} عكاظ OKAZ — طرابلس، ليبيا. المنصة لا تحتفظ بأي أرصدة مالية للمستخدمين.</div>
      </div>
    </footer>
  );
}
