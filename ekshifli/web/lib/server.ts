import { notFound } from "next/navigation";

/** قراءة من الخادم لصفحات الدليل العامة، حتى تظهر في محركات البحث وتفتح بسرعة. */
export async function serverGet(path: string) {
  const r = await fetch(`${process.env.API_URL ?? "http://127.0.0.1:8000"}/api${path}`, { cache: "no-store" });
  if (r.status === 404 || r.status === 422) notFound();
  if (!r.ok) throw new Error(`API ${r.status}`);
  return r.json();
}
