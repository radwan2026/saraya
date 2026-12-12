"use client";
import { useActionState, useState } from "react";
import { proposeScheduleAction, cancelTxAction, disputeTxAction, reviewAction } from "@/app/actions/exchange";
import { resolveDisputeAction } from "@/app/actions/admin";
import { SubmitButton, FormStatus } from "@/components/ui/client";
import { Field, Input, Select, Textarea, btn } from "@/components/ui";
import { Star } from "lucide-react";

export function ScheduleForm({ txId, cities, defaults }: { txId: string; cities: { id: number; name_ar: string }[]; defaults?: { at?: string; place?: string; city?: number | null } }) {
  const [state, action] = useActionState(proposeScheduleAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="transactionId" value={txId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="الموعد" name="meetingAt" error={state?.fields?.meetingAt} required><Input id="meetingAt" type="datetime-local" name="meetingAt" defaultValue={defaults?.at} required /></Field>
        <Field label="المدينة" name="meetingCityId"><Select id="meetingCityId" name="meetingCityId" defaultValue={defaults?.city ?? ""}><option value="">—</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}</Select></Field>
      </div>
      <Field label="مكان التسليم" name="meetingPlace" error={state?.fields?.meetingPlace} required hint="ننصح بمكان عام ومزدحم (مقهى، مركز تجاري) لسلامتك.">
        <Input id="meetingPlace" name="meetingPlace" defaultValue={defaults?.place} maxLength={300} required placeholder="مثال: مقهى … في حي الأندلس" />
      </Field>
      <FormStatus state={state} />
      <SubmitButton>اقتراح الموعد</SubmitButton>
    </form>
  );
}

export function ReasonForm({ txId, kind }: { txId: string; kind: "cancel" | "dispute" }) {
  const [state, action] = useActionState(kind === "cancel" ? cancelTxAction : disputeTxAction, null);
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={btn(kind === "cancel" ? "ghost" : "outline", "md", kind === "dispute" ? "!border-red-200 !text-red-700" : "")}>{kind === "cancel" ? "إلغاء العملية" : "فتح نزاع"}</button>;
  return (
    <form action={action} className="w-full space-y-2 rounded-xl border border-mist bg-white p-4">
      <input type="hidden" name="transactionId" value={txId} />
      <Field label={kind === "cancel" ? "سبب الإلغاء" : "اشرح المشكلة"} name="reason" error={state?.fields?._ ?? state?.fields?.reason}>
        <Textarea id="reason" name="reason" required minLength={kind === "cancel" ? 3 : 10} maxLength={1000} rows={3} />
      </Field>
      <FormStatus state={state} />
      <div className="flex gap-2"><SubmitButton variant={kind === "cancel" ? "primary" : "danger"}>{kind === "cancel" ? "تأكيد الإلغاء" : "إرسال النزاع للإدارة"}</SubmitButton><button type="button" className={btn("ghost")} onClick={() => setOpen(false)}>تراجع</button></div>
    </form>
  );
}

function StarInput({ name, label }: { name: string; label: string }) {
  const [v, setV] = useState(0);
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{label}</legend>
      <div className="mt-1 flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((i) => (
          <label key={i} className="cursor-pointer">
            <input type="radio" name={name} value={i} required checked={v === i} onChange={() => setV(i)} className="peer sr-only" />
            <Star className={`h-7 w-7 peer-focus-visible:ring-2 peer-focus-visible:ring-gold ${i <= v ? "fill-gold text-gold" : "text-charcoal/25"}`} aria-label={`${i} نجوم`} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function ReviewForm({ txId, revieweeId, name }: { txId: string; revieweeId: string; name: string }) {
  const [state, action] = useActionState(reviewAction, null);
  if (state?.ok) return <FormStatus state={state} />;
  return (
    <form action={action} className="space-y-3 rounded-xl border border-gold/40 bg-gold-light/20 p-4">
      <h3 className="font-bold">قيّم {name}</h3>
      <input type="hidden" name="transactionId" value={txId} /><input type="hidden" name="revieweeId" value={revieweeId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <StarInput name="rating" label="التقييم العام" /><StarInput name="commitment" label="الالتزام بالموعد والاتفاق" />
        <StarInput name="accuracy" label="مطابقة المنتج للوصف" /><StarInput name="communication" label="حسن التعامل" />
      </div>
      <Textarea name="comment" maxLength={1000} rows={2} placeholder="تعليق اختياري" aria-label="تعليق" />
      <FormStatus state={state} />
      <SubmitButton variant="gold">نشر التقييم</SubmitButton>
    </form>
  );
}

export function ResolveForm({ txId }: { txId: string }) {
  const [state, action] = useActionState(resolveDisputeAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="transactionId" value={txId} />
      <Field label="القرار" name="outcome"><Select id="outcome" name="outcome"><option value="completed">اعتبار التبادل مكتملاً</option><option value="cancelled">إلغاء العملية وإعادة العناصر للسوق</option></Select></Field>
      <Field label="ملاحظة القرار (تظهر للأطراف)" name="note"><Textarea id="note" name="note" required minLength={3} /></Field>
      <FormStatus state={state} />
      <SubmitButton variant="danger">اعتماد القرار</SubmitButton>
    </form>
  );
}
