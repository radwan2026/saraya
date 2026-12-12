"use client";
import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Info, Plus } from "lucide-react";
import { createOfferAction, counterOfferAction } from "@/app/actions/exchange";
import { SubmitButton, FormStatus } from "@/components/ui/client";
import { Field, Input, Select, Textarea, btn, cx, Alert } from "@/components/ui";
import { lyd } from "@/lib/format";

export type Item = { id: string; title: string; value: number; image: string | null; kind: string };

function ItemPicker({ items, name, selected, onToggle, locked }: { items: Item[]; name: string; selected: Set<string>; onToggle: (id: string) => void; locked?: string }) {
  return (
    <ul className="space-y-2">
      {items.map((it) => {
        const on = selected.has(it.id);
        return (
          <li key={it.id}>
            <label className={cx("flex cursor-pointer items-center gap-3 rounded-xl border-2 p-2.5 transition", on ? "border-brand bg-brand-50" : "border-mist bg-white hover:border-brand/30", locked === it.id && "cursor-default")}>
              <input type="checkbox" name={name} value={it.id} checked={on} disabled={locked === it.id} onChange={() => onToggle(it.id)} className="h-4 w-4 accent-brand" />
              {locked === it.id && <input type="hidden" name={name} value={it.id} />}
              {it.image ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={it.image} alt="" className="h-12 w-12 rounded-lg object-cover" /> : <span className="h-12 w-12 rounded-lg bg-mist" />}
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{it.title}</span><span className="text-sm text-brand">{lyd(it.value)}</span></span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

export function OfferBuilder({ mode, targetId, mine, theirs, offerId, acceptsCash, defaults }: {
  mode: "new" | "counter"; targetId: string; mine: Item[]; theirs: Item[]; offerId?: string; acceptsCash: boolean;
  defaults?: { offered: string[]; requested: string[] };
}) {
  const [state, action] = useActionState(mode === "new" ? createOfferAction : counterOfferAction, null);
  const [offered, setOffered] = useState(new Set(defaults?.offered ?? []));
  const [requested, setRequested] = useState(new Set(defaults?.requested ?? [targetId]));
  const [cash, setCash] = useState(0);
  const [dir, setDir] = useState("none");
  const toggle = (s: Set<string>, set: (x: Set<string>) => void) => (id: string) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); set(n); };
  const sum = (items: Item[], sel: Set<string>) => items.filter((i) => sel.has(i.id)).reduce((a, b) => a + b.value, 0);
  const give = sum(mine, offered), get = sum(theirs, requested);
  const giveTotal = give + (dir === "offerer_pays" ? cash : 0), getTotal = get + (dir === "receiver_pays" ? cash : 0);
  const gap = useMemo(() => Math.round(get - give), [get, give]);
  const f = state?.fields ?? {};
  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[1fr_340px]">
      {offerId && <input type="hidden" name="offerId" value={offerId} />}
      <div className="space-y-6">
        <section aria-labelledby="give">
          <h2 id="give" className="mb-3 font-bold text-emerald-deep">ما ستقدّمه من ممتلكاتك</h2>
          {mine.length ? <ItemPicker items={mine} name="offered" selected={offered} onToggle={toggle(offered, setOffered)} /> : (
            <Alert tone="warn">ليس لديك عروض نشطة لتقديمها. <Link href="/products/new" className="font-bold underline">أضف منتجاً أو خدمة</Link> أولاً{acceptsCash ? "، أو قدّم فرق قيمة فقط." : "."}</Alert>
          )}
          {mine.length > 0 && <Link href="/products/new" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand"><Plus className="h-4 w-4" />أضف عنصراً جديداً</Link>}
        </section>
        <section aria-labelledby="get">
          <h2 id="get" className="mb-3 font-bold text-emerald-deep">ما تطلبه {theirs.length > 1 && <span className="text-sm font-normal text-charcoal/55">(يمكنك إضافة عناصر أخرى من نفس المعلن)</span>}</h2>
          <ItemPicker items={theirs} name="requested" selected={requested} onToggle={toggle(requested, setRequested)} locked={mode === "new" ? targetId : undefined} />
        </section>
        {acceptsCash && (
          <section className="rounded-2xl bg-ivory p-4" aria-labelledby="cash">
            <h2 id="cash" className="mb-1 font-bold">فرق القيمة (اختياري)</h2>
            <p className="mb-3 text-xs text-charcoal/60">يُتفق عليه ويُدفع مباشرة بين الطرفين عند التسليم. عكاظ لا تستلم ولا تحتفظ بأي مبالغ.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="المبلغ (د.ل)" name="cashDifference" error={f.cashDifference}><Input id="cashDifference" name="cashDifference" type="number" min={0} value={cash || ""} onChange={(e) => setCash(Math.max(0, Number(e.target.value) || 0))} /></Field>
              <Field label="من يدفع؟" name="cashDirection" error={f.cashDirection}>
                <Select id="cashDirection" name="cashDirection" value={dir} onChange={(e) => setDir(e.target.value)}>
                  <option value="none">بدون فرق</option><option value="offerer_pays">{mode === "new" ? "أنا أدفع الفرق" : "أنا أدفع الفرق"}</option><option value="receiver_pays">الطرف الآخر يدفع الفرق</option>
                </Select>
              </Field>
            </div>
          </section>
        )}
        <Field label="رسالة توضيحية" name="message" error={f.message}><Textarea id="message" name="message" maxLength={1000} placeholder="عرّف بعرضك ولماذا يناسب الطرف الآخر" /></Field>
        <Field label="شروط التبادل (اختياري)" name="terms" error={f.terms}><Textarea id="terms" name="terms" maxLength={1000} rows={2} placeholder="مثال: التسليم في طرابلس خلال أسبوع، مع فحص الجهاز قبل التبادل" /></Field>
      </div>
      <aside className="lg:sticky lg:top-32 lg:self-start">
        <div className="rounded-2xl bg-white p-5 shadow-card">
          <h2 className="mb-4 flex items-center gap-2 font-bold"><ArrowLeftRight className="h-4 w-4 text-gold-dark" />ملخص العرض</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt>قيمة ما تقدمه</dt><dd className="font-bold">{lyd(giveTotal)}</dd></div>
            <div className="flex justify-between"><dt>قيمة ما تطلبه</dt><dd className="font-bold">{lyd(getTotal)}</dd></div>
            <div className={cx("flex justify-between rounded-lg px-2 py-1.5", Math.abs(gap) < 0.15 * Math.max(get, 1) ? "bg-brand-50 text-brand" : "bg-gold-light/40 text-[#6b4e10]")}>
              <dt>فرق القيم التقديرية</dt><dd className="font-bold">{lyd(Math.abs(gap))}</dd>
            </div>
          </dl>
          {gap > 0 && acceptsCash && dir === "none" && <p className="mt-2 flex gap-1 text-xs text-charcoal/60"><Info className="h-3.5 w-3.5 shrink-0" />يمكنك اقتراح فرق قيمة لتقريب العرض.</p>}
          <div className="mt-4"><FormStatus state={state} /></div>
          <SubmitButton size="lg" className="mt-3 w-full" pendingText="جارٍ الإرسال…">{mode === "new" ? "إرسال عرض التبادل" : "إرسال العرض المضاد"}</SubmitButton>
          <p className="mt-2 text-center text-xs text-charcoal/50">العرض صالح لمدة 7 أيام ويمكنك سحبه قبل الرد.</p>
        </div>
      </aside>
    </form>
  );
}
