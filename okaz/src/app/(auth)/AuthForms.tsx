"use client";
import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { loginAction, registerAction, sendVerifyOtpAction, confirmPhoneAction, forgotPasswordAction, resetPasswordAction } from "@/app/actions/auth";
import { SubmitButton, FormStatus } from "@/components/ui/client";
import { Field, Input, Select, cx, Alert } from "@/components/ui";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(loginAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <Field label="رقم الهاتف" name="phone" error={state?.fields?.phone}><Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="09XXXXXXXX" dir="ltr" className="text-end" required /></Field>
      <Field label="كلمة المرور" name="password" error={state?.fields?.password}><Input id="password" name="password" type="password" autoComplete="current-password" required /></Field>
      <div className="text-end"><Link href="/forgot-password" className="text-sm font-semibold text-brand hover:underline">نسيت كلمة المرور؟</Link></div>
      <FormStatus state={state?.fields ? null : state} />
      <SubmitButton size="lg" className="w-full" pendingText="جارٍ الدخول…">تسجيل الدخول</SubmitButton>
    </form>
  );
}

export function RegisterForm({ cities }: { cities: { id: number; name_ar: string }[] }) {
  const [state, action] = useActionState(registerAction, null);
  const [type, setType] = useState("individual");
  const f = state?.fields ?? {};
  return (
    <form action={action} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">نوع الحساب</legend>
        <div className="grid grid-cols-3 gap-2">
          {[["individual", "فرد"], ["merchant", "تاجر"], ["business", "شركة"]].map(([v, l]) => (
            <label key={v} className={cx("cursor-pointer rounded-xl border-2 p-2.5 text-center text-sm font-semibold", type === v ? "border-brand bg-brand-50 text-brand" : "border-mist")}>
              <input type="radio" name="accountType" value={v} checked={type === v} onChange={() => setType(v)} className="sr-only" />{l}
            </label>
          ))}
        </div>
        {type !== "individual" && <p className="mt-2 text-xs text-charcoal/60">بعد التسجيل يمكنك إنشاء متجرك من لوحة التحكم وطلب التوثيق التجاري.</p>}
      </fieldset>
      <Field label={type === "business" ? "اسم المسؤول" : "الاسم"} name="displayName" error={f.displayName} required><Input id="displayName" name="displayName" autoComplete="name" required maxLength={60} /></Field>
      <Field label="رقم الهاتف الليبي" name="phone" error={f.phone} required hint="سنرسل رمز تحقق لتوثيق الرقم"><Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="09XXXXXXXX" dir="ltr" className="text-end" required /></Field>
      <Field label="كلمة المرور" name="password" error={f.password} required hint="8 أحرف على الأقل وتحتوي على حروف وأرقام"><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
      <Field label="المدينة" name="cityId" error={f.cityId}><Select id="cityId" name="cityId" defaultValue=""><option value="">اختر مدينتك</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}</Select></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="acceptTerms" required className="mt-1 h-4 w-4 accent-brand" />
        <span>أوافق على <Link href="/terms" className="font-semibold text-brand underline" target="_blank">شروط الاستخدام</Link> و<Link href="/privacy" className="font-semibold text-brand underline" target="_blank">سياسة الخصوصية</Link></span></label>
      {f.acceptTerms && <p className="text-sm text-red-600">{f.acceptTerms}</p>}
      <FormStatus state={state?.fields ? null : state} />
      <SubmitButton size="lg" className="w-full" pendingText="جارٍ إنشاء الحساب…">إنشاء حساب</SubmitButton>
    </form>
  );
}

export function VerifyPhone({ autoSend, phone }: { autoSend: boolean; phone: string }) {
  const [sent, send, sending] = useActionState(sendVerifyOtpAction, null);
  const [state, confirm] = useActionState(confirmPhoneAction, null);
  const [auto, setAuto] = useState(autoSend);
  useEffect(() => { if (auto) { setAuto(false); const fd = new FormData(); (send as (f: FormData) => void)(fd); } }, [auto, send]);
  return (
    <div className="space-y-5">
      <p className="text-charcoal/70">سنرسل رمزاً من 6 أرقام إلى <b dir="ltr">{phone}</b></p>
      <form action={send}><SubmitButton variant="outline" className="w-full" pendingText="جارٍ الإرسال…">{sent?.message ? "إعادة إرسال الرمز" : "أرسل رمز التحقق"}</SubmitButton></form>
      {sending && <p className="text-sm text-charcoal/60">جارٍ الإرسال…</p>}
      <FormStatus state={sent} />
      {sent?.devCode && <Alert tone="warn">بيئة تطوير: مزود الرسائل غير مفعّل. رمزك هو <b dir="ltr" className="text-lg tracking-widest">{sent.devCode}</b></Alert>}
      <form action={confirm} className="space-y-3">
        <Field label="رمز التحقق" name="code" error={state?.error}>
          <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required dir="ltr" className="text-center text-2xl tracking-[0.5em]" />
        </Field>
        <SubmitButton size="lg" className="w-full">توثيق الرقم</SubmitButton>
      </form>
    </div>
  );
}

export function ForgotPassword() {
  const [sent, send] = useActionState(forgotPasswordAction, null);
  const [state, reset] = useActionState(resetPasswordAction, null);
  const [phone, setPhone] = useState("");
  return (
    <div className="space-y-5">
      <form action={send} className="space-y-3">
        <Field label="رقم الهاتف" name="phone" error={sent?.fields?.phone}><Input id="phone" name="phone" type="tel" dir="ltr" className="text-end" placeholder="09XXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
        <SubmitButton variant="outline" className="w-full">أرسل رمز إعادة التعيين</SubmitButton>
      </form>
      <FormStatus state={sent?.fields ? null : sent} />
      {sent?.devCode && <Alert tone="warn">بيئة تطوير: الرمز هو <b dir="ltr">{sent.devCode}</b></Alert>}
      {sent?.ok && (
        <form action={reset} className="space-y-3 border-t border-mist pt-5">
          <input type="hidden" name="phone" value={phone} />
          <Field label="الرمز" name="code"><Input id="code" name="code" inputMode="numeric" maxLength={6} required dir="ltr" className="text-center tracking-[0.4em]" /></Field>
          <Field label="كلمة المرور الجديدة" name="password" error={state?.fields?.password}><Input id="password" name="password" type="password" autoComplete="new-password" required /></Field>
          <FormStatus state={state?.fields?.password ? null : state} />
          <SubmitButton className="w-full">تعيين كلمة المرور</SubmitButton>
        </form>
      )}
    </div>
  );
}
