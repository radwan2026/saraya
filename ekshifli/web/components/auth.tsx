"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app";
import { Field, Form } from "@/components/ui";
import { api } from "@/lib/api";

const ROLES = [["customer", "صاحب سيارة"], ["merchant", "تاجر قطع غيار"], ["workshop", "ورشة أو فني"], ["supplier", "مورد جملة"]];
const PARTNER = ["merchant", "workshop", "supplier"];

/** يقبل مسارات داخل الموقع فقط، حتى لا يُستغل الرابط للتحويل إلى موقع آخر. */
const safe = (n: string | null) => (n && /^\/(?![/\\])/.test(n) ? n : null);

export function Auth({ register }: { register?: boolean }) {
  const { refresh, meta } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const next = safe(params.get("next"));
  const [role, setRole] = useState(ROLES.some(([k]) => k === params.get("role")) ? params.get("role")! : "customer");
  return (
    <div className="narrow page stack" style={{ maxWidth: "30rem" }}>
      <h1>{register ? "حساب جديد" : "تسجيل الدخول"}</h1>
      {register && <div className="choices" role="group" aria-label="نوع الحساب">{ROLES.map(([k, l]) => <button type="button" key={k} aria-pressed={role === k} onClick={() => setRole(k)}>{l}</button>)}</div>}
      <Form submit={register ? "أنشئ الحساب" : "ادخل"} onSubmit={async (f) => {
        const u = await api(register ? "/auth/register" : "/auth/login", { json: register ? { name: f.name, phone: f.phone, password: f.password, city: f.city, role, accept_terms: f.terms === "on" } : { phone: f.phone, password: f.password } });
        await refresh();
        router.replace(next ?? (u.role === "admin" ? "/admin" : PARTNER.includes(u.role) ? "/partner" : "/"));
      }}>
        {register && <Field label={role === "customer" ? "الاسم" : "اسم المسؤول"}><input name="name" required minLength={2} maxLength={80} autoComplete="name" /></Field>}
        <Field label="رقم الهاتف"><input name="phone" type="tel" dir="ltr" required placeholder="0912345678" autoComplete="tel" /></Field>
        <Field label="كلمة المرور" hint={register ? "8 أحرف على الأقل" : undefined}><input name="password" type="password" dir="ltr" required minLength={register ? 8 : 1} autoComplete={register ? "new-password" : "current-password"} /></Field>
        {register && <>
          <Field label="المدينة"><select name="city" defaultValue="طرابلس">{(meta?.cities ?? ["طرابلس"]).map((c) => <option key={c}>{c}</option>)}</select></Field>
          <label className="check"><input type="checkbox" name="terms" required /><span>أوافق على <Link href="/terms" target="_blank">الشروط</Link> و<Link href="/privacy" target="_blank">سياسة الخصوصية</Link></span></label>
          {role !== "customer" && <p className="hint">بعد التسجيل تكمل ملف نشاطك، وتراجعه الإدارة قبل ظهوره للعملاء.</p>}
        </>}
      </Form>
      {register ? <p>عندك حساب؟ <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>سجّل الدخول</Link></p>
        : <><p>ما عندكش حساب؟ <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>أنشئ حساباً</Link></p><p className="hint">نسيت كلمة المرور؟ تواصل مع إدارة المنصة لإصدار كلمة مؤقتة. الكشف متاح دون حساب.</p></>}
    </div>
  );
}
