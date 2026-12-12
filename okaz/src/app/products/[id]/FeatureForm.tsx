"use client";
import { useActionState } from "react";
import { Star } from "lucide-react";
import { requestFeaturedAction } from "@/app/actions/products";
import { SubmitButton, FormStatus } from "@/components/ui/client";

export function FeatureForm({ productId, plans }: { productId: string; plans: { code: string; name: string; price: string }[] }) {
  const [state, action] = useActionState(requestFeaturedAction, null);
  return (
    <details className="rounded-xl border border-gold/40 bg-gold-light/20 p-3">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#6b4e10]"><Star className="h-4 w-4" />ميّز عرضك ليظهر أولاً</summary>
      <form action={action} className="mt-3 space-y-2">
        <input type="hidden" name="productId" value={productId} />
        {plans.map((p, i) => (
          <label key={p.code} className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm">
            <span className="flex items-center gap-2"><input type="radio" name="plan" value={p.code} defaultChecked={i === 0} className="accent-brand" />{p.name}</span><b>{p.price} د.ل</b>
          </label>
        ))}
        <p className="text-xs text-charcoal/60">الدفع حالياً يدوي (تحويل بنكي/نقدي) ويُفعَّل التمييز بعد تأكيد الإدارة. لا يتم أي خصم إلكتروني.</p>
        <FormStatus state={state} />
        <SubmitButton variant="gold" className="w-full">طلب التمييز</SubmitButton>
      </form>
    </details>
  );
}
