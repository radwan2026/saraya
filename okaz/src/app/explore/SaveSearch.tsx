"use client";
import { useActionState, useRef } from "react";
import { BellPlus } from "lucide-react";
import { saveSearchAction } from "@/app/actions/products";
import { SubmitButton, FormStatus } from "@/components/ui/client";
import { btn, Input } from "@/components/ui";

export function SaveSearch({ query }: { query: string }) {
  const [state, action] = useActionState(saveSearchAction, null);
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.showModal()} className={btn("subtle", "sm")}><BellPlus className="h-4 w-4" />احفظ البحث ونبّهني</button>
      <dialog ref={ref} className="w-[min(92vw,420px)] rounded-2xl p-6 shadow-lift backdrop:bg-charcoal/50">
        <form action={action} className="space-y-3">
          <h2 className="text-lg font-bold">حفظ البحث</h2>
          <p className="text-sm text-charcoal/60">سنرسل لك إشعاراً عند نشر عرض جديد يطابق هذا البحث.</p>
          <input type="hidden" name="query" value={query} />
          <Input name="name" placeholder="اسم البحث (مثال: ثلاجات طرابلس)" required maxLength={80} aria-label="اسم البحث" />
          <FormStatus state={state} />
          <div className="flex justify-end gap-2"><button type="button" className={btn("ghost")} onClick={() => ref.current?.close()}>إغلاق</button><SubmitButton>حفظ</SubmitButton></div>
        </form>
      </dialog>
    </>
  );
}
