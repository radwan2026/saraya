"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp, useRequireUser } from "@/components/app";
import { Action, Field, Form, Loading, Modal } from "@/components/ui";
import { api } from "@/lib/api";

export default function Account() {
  const user = useRequireUser();
  const { meta, toast, refresh } = useApp();
  const [del, setDel] = useState(false);
  if (!user || !meta) return <div className="narrow page"><Loading /></div>;
  return (
    <div className="narrow page stack big">
      <div className="stack"><h1>{user.name}</h1><p className="muted"><span dir="ltr">{user.phone}</span></p>
        <nav className="row" aria-label="صفحات حسابي">
          <Link className="btn small ghost" href="/garage">كراجي</Link><Link className="btn small ghost" href="/cases">سجل الكشوفات</Link><Link className="btn small ghost" href="/requests">طلباتي</Link>
          <Link className="btn small ghost" href="/notifications">الإشعارات</Link>
          <Action className="btn small ghost" run={async () => { await api("/auth/logout", { method: "POST" }); window.location.assign("/"); }}>تسجيل الخروج</Action>
        </nav></div>
      <section className="panel"><h2>بياناتي</h2><Form submit="احفظ" onSubmit={async (f) => { await api("/auth/me", { method: "PATCH", json: f }); await refresh(); toast("حُفظت بياناتك"); }}>
        <Field label="الاسم"><input name="name" required minLength={2} maxLength={80} defaultValue={user.name} /></Field>
        <Field label="المدينة"><select name="city" defaultValue={user.city ?? "طرابلس"}>{meta.cities.map((c) => <option key={c}>{c}</option>)}</select></Field></Form></section>
      <section className="panel"><h2>كلمة المرور</h2><Form submit="غيّر كلمة المرور" onSubmit={async (f) => { await api("/auth/password", { json: f }); toast("تغيرت كلمة المرور، وخرجت الأجهزة الأخرى"); }}>
        <Field label="الحالية"><input name="current" type="password" dir="ltr" required autoComplete="current-password" /></Field>
        <Field label="الجديدة" hint="8 أحرف على الأقل"><input name="new" type="password" dir="ltr" required minLength={8} autoComplete="new-password" /></Field></Form></section>
      <section className="stack"><h2>حذف الحساب</h2><p>يُحذف كراجك وكشوفاتك وملفاتك نهائياً.</p><div><button className="btn small danger" onClick={() => setDel(true)}>احذف حسابي</button></div></section>
      <Modal title="حذف الحساب نهائياً" open={del} onClose={() => setDel(false)}>
        <Form submit="احذف حسابي نهائياً" onSubmit={async (f) => { await api("/auth/delete-account", { json: f }); window.location.assign("/"); }}>
          <p>لا يمكن التراجع عن هذه الخطوة.</p><Field label="كلمة المرور للتأكيد"><input name="password" type="password" dir="ltr" required autoComplete="current-password" /></Field></Form></Modal>
    </div>
  );
}
