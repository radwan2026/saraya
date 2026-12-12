"use client";
import { useActionState, useRef } from "react";
import { Flag } from "lucide-react";
import { reportAction } from "@/app/actions/products";
import { SubmitButton, FormStatus } from "./ui/client";
import { btn, Select, Textarea, Label } from "./ui";

const REASONS: [string, string][] = [["fake", "منتج وهمي أو غير حقيقي"], ["fraud", "احتيال أو محاولة نصب"], ["prohibited", "سلعة أو خدمة محظورة"],
  ["abuse", "إساءة أو سلوك غير لائق"], ["suspicious", "حساب مشبوه"], ["spam", "رسائل مزعجة"], ["other", "سبب آخر"]];

export function ReportDialog({ targetType, targetId, label = "إبلاغ", compact }: { targetType: string; targetId: string; label?: string; compact?: boolean }) {
  const [state, action] = useActionState(reportAction, null);
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className={compact ? "inline-flex items-center gap-1 text-xs text-charcoal/50 hover:text-red-600" : btn("ghost", "sm", "text-charcoal/60 hover:text-red-600")}>
        <Flag className="h-4 w-4" />{label}
      </button>
      <dialog ref={ref} className="w-[min(92vw,440px)] rounded-2xl p-6 shadow-lift backdrop:bg-charcoal/50" aria-label="نموذج البلاغ">
        {state?.ok ? (
          <div className="space-y-4"><FormStatus state={state} /><button className={btn("primary", "md", "w-full")} onClick={() => ref.current?.close()}>إغلاق</button></div>
        ) : (
          <form action={action} className="space-y-3">
            <h2 className="text-lg font-bold">الإبلاغ عن مخالفة</h2>
            <input type="hidden" name="targetType" value={targetType} /><input type="hidden" name="targetId" value={targetId} />
            <div><Label htmlFor="reason">السبب</Label><Select id="reason" name="reason" required defaultValue="">{[["", "اختر السبب"], ...REASONS].map(([v, l]) => <option key={v} value={v} disabled={!v}>{l}</option>)}</Select></div>
            <div><Label htmlFor="details">تفاصيل (اختياري)</Label><Textarea id="details" name="details" maxLength={2000} placeholder="ساعدنا بتوضيح المشكلة" /></div>
            <FormStatus state={state} />
            <div className="flex justify-end gap-2"><button type="button" className={btn("ghost")} onClick={() => ref.current?.close()}>إلغاء</button><SubmitButton variant="danger">إرسال البلاغ</SubmitButton></div>
          </form>
        )}
      </dialog>
    </>
  );
}
