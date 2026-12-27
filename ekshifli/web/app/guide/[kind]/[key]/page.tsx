import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { Icon, LightIcon } from "@/components/icons";
import { serverGet } from "@/lib/server";

type Props = { params: Promise<{ kind: string; key: string }> };
const load = cache((kind: string, key: string) => serverGet(`/guide/${encodeURIComponent(kind)}/${encodeURIComponent(key)}`));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, key } = await params;
  const g = await load(kind, key);
  return { title: kind === "codes" ? `رمز ${key}: ${g.name}` : g.name, description: g.desc ?? undefined };
}

export default async function Entry({ params }: Props) {
  const { kind, key } = await params;
  const g = await load(kind, key);
  return (
    <article className="narrow page stack big">
      <div className="stack">
        <p><Link href="/guide">كل الدليل</Link></p>
        <div className={`row lit-${g.color ?? ""}`}>{kind === "lights" && <LightIcon name={key} />}<h1>{kind === "codes" && <><code>{key}</code> </>}{g.name}</h1></div>
        {g.desc && <p>{g.desc}</p>}
      </div>
      {g.safety.map((s: any) => <section key={s.title} className="stop"><h2><Icon name="alert" /> {s.title}</h2><p>{s.advice}</p></section>)}
      {g.causes.length > 0 && <section className="stack"><h2>أسباب محتملة للفحص</h2><ul className="cause-list">{g.causes.map((c: any) => <li key={c.key} className="cause"><h3>{c.name}</h3><p>{c.why}</p><p className="next-step">للتأكد: {c.next}.</p></li>)}</ul></section>}
      {g.questions && <section className="stack"><h2>أسئلة تضيّق الاحتمالات</h2><ul>{g.questions.map((q: string) => <li key={q}>{q}</li>)}</ul></section>}
      <section className="panel mist"><h2>عندك هذه المشكلة؟</h2><p>جاوب على أسئلة قصيرة، ونرتب لك الأسباب حسب سيارتك.</p><div><Link className="btn" href={kind === "symptoms" ? `/diagnose?text=${encodeURIComponent(g.name)}` : "/diagnose"}>اكشف على سيارتك</Link></div></section>
      <p className="hint">معلومات عامة لا تغني عن الفحص. إصدار {g.version}{!g.reviewed && "، مسودة لم يعتمدها مستشار فني بعد"}.</p>
    </article>
  );
}
