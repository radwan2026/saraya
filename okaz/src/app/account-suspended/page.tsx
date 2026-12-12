import { logoutAction } from "@/app/actions/auth";
export default function Suspended() {
  return <div className="mx-auto max-w-lg px-4 py-20 text-center"><h1 className="text-2xl font-bold text-red-700">حسابك موقوف</h1><p className="mt-3 text-charcoal/70">تم إيقاف حسابك مؤقتاً من قبل فريق عكاظ. للاستفسار تواصل مع الدعم عبر صفحة المساعدة.</p>
    <form action={logoutAction} className="mt-6"><button className="font-bold text-brand underline">تسجيل الخروج</button></form></div>;
}
