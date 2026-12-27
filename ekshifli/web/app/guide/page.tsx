import type { Metadata } from "next";
import Link from "next/link";
import { LightIcon } from "@/components/icons";
import { serverGet } from "@/lib/server";

export const metadata: Metadata = { title: "دليل الأعطال ولمبات العدادات", description: "معاني لمبات التحذير ورموز OBD والأعراض الشائعة، بالعربية." };

export default async function Guide() {
  const g = await serverGet("/guide");
  return (
    <div className="wrap page stack big">
      <div className="stack"><h1>دليل الأعطال</h1>{!g.reviewed && <p className="note">محتوى هذا الدليل مسودة لم يعتمدها مستشار فني بعد. استخدمه لفهم المشكلة، لا لاتخاذ قرار الإصلاح.</p>}</div>
      <section className="stack"><h2>لمبات العدادات</h2><ul className="cards">{g.lights.map((l: any) => <li key={l.key} className={`row lit-${l.color}`}><LightIcon name={l.key} /><Link href={`/guide/lights/${l.key}`}>{l.name}</Link></li>)}</ul></section>
      <section className="stack"><h2>الأعراض</h2><ul className="cards">{g.symptoms.map((s: any) => <li key={s.key}><Link href={`/guide/symptoms/${s.key}`}>{s.name}</Link></li>)}</ul></section>
      <section className="stack"><h2>رموز OBD</h2><ul className="cards">{g.codes.map((c: any) => <li key={c.key}><Link href={`/guide/codes/${c.key}`}><code>{c.key}</code> {c.name}</Link></li>)}</ul></section>
    </div>
  );
}
