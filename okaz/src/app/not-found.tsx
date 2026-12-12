import { SearchX } from "lucide-react";
import { LinkButton } from "@/components/ui";
export default function NotFound() {
  return (
    <div className="mx-auto grid max-w-md place-items-center px-4 py-24 text-center">
      <SearchX className="h-14 w-14 text-gold" />
      <h1 className="mt-4 text-2xl font-bold text-emerald-deep">الصفحة غير موجودة</h1>
      <p className="mt-2 text-charcoal/65">ربما حُذف العرض أو لم تعد لديك صلاحية الوصول إليه.</p>
      <div className="mt-6 flex gap-2"><LinkButton href="/">الرئيسية</LinkButton><LinkButton href="/explore" variant="outline">تصفح السوق</LinkButton></div>
    </div>
  );
}
