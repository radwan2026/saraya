"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { Check, Package, Wrench, Lightbulb, Cog, Boxes, Save, ArrowLeft, Trash2, Star, ImagePlus } from "lucide-react";
import { createDraftAction, saveStepAction, uploadImagesAction, publishAction, removeImageAction, coverImageAction } from "@/app/actions/products";
import { SubmitButton, FormStatus, type ActionState } from "@/components/ui/client";
import { Field, Input, Select, Textarea, btn, cx, Alert } from "@/components/ui";
import type { Category, City } from "@/server/services/taxonomy";
import { CONDITION_LABEL, KIND_LABEL, lyd } from "@/lib/format";

export const STEPS = ["نوع العرض", "الصور والوصف", "القيمة والموقع", "ماذا تريد مقابله؟", "المراجعة والنشر"];

export function StepBar({ step, productId, maxStep }: { step: number; productId?: string; maxStep: number }) {
  return (
    <ol className="mb-8 grid grid-cols-5 gap-1.5" aria-label="خطوات إضافة العرض">
      {STEPS.map((s, i) => {
        const n = i + 1, done = n < step, cur = n === step, reachable = productId && n <= maxStep;
        const inner = (
          <>
            <span className={cx("grid h-8 w-8 place-items-center rounded-full text-sm font-bold", done ? "bg-brand text-white" : cur ? "bg-gold text-emerald-deep" : "bg-mist text-charcoal/50")}>{done ? <Check className="h-4 w-4" /> : n}</span>
            <span className={cx("mt-1 hidden text-xs font-semibold sm:block", cur ? "text-emerald-deep" : "text-charcoal/55")}>{s}</span>
          </>
        );
        return <li key={s} className="flex flex-col items-center text-center" aria-current={cur ? "step" : undefined}>
          {reachable && !cur ? <Link href={`/products/${productId}/edit?step=${n}`} className="flex flex-col items-center">{inner}</Link> : inner}
        </li>;
      })}
    </ol>
  );
}

const KIND_ICONS = { product: Package, service: Wrench, skill: Lightbulb, equipment: Cog, stock: Boxes };

type P = {
  id: string; kind: string; title: string; category_id: number | null; subcategory_id: number | null; description: string; condition: string; quantity: number;
  estimated_value: string; city_id: number | null; district_id: number | null; negotiable: boolean; wanted_description: string | null;
  accepts_direct: boolean; accepts_cash_difference: boolean; accepts_multi_party: boolean; status: string;
  images: { id: string; url: string }[]; wanted: { category_id: number | null; keywords: string | null }[]; business_id: string | null;
};

function Actions({ step, productId }: { step: number; productId?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-mist pt-5">
      {step > 1 && productId ? <Link href={`/products/${productId}/edit?step=${step - 1}`} className={btn("ghost")}>السابق</Link> : <span />}
      <div className="flex gap-2">
        {productId && <SubmitButton variant="outline" name="intent" value="draft"><Save className="h-4 w-4" />حفظ كمسودة</SubmitButton>}
        <SubmitButton name="intent" value="next">التالي<ArrowLeft className="h-4 w-4" /></SubmitButton>
      </div>
    </div>
  );
}

function useCat(cats: Category[], initial?: number | null) {
  const [cat, setCat] = useState<number | "">(initial ?? "");
  return { cat, setCat, subs: cats.find((c) => c.id === cat)?.subcategories ?? [] };
}

export function Step1({ cats, stores, p }: { cats: Category[]; stores: { id: string; name: string }[]; p?: P }) {
  const [state, action] = useActionState<ActionState, FormData>(p ? saveStepAction : createDraftAction, null);
  const [kind, setKind] = useState(p?.kind ?? "product");
  const { cat, setCat, subs } = useCat(cats, p?.category_id);
  const f = state?.fields ?? {};
  return (
    <form action={action} className="space-y-6">
      {p && <><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="step" value="1" /></>}
      <fieldset>
        <legend className="mb-3 text-sm font-semibold">نوع العرض <span className="text-red-600">*</span></legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {Object.entries(KIND_ICONS).map(([k, I]) => (
            <label key={k} className={cx("flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 p-4 text-sm font-semibold transition", kind === k ? "border-brand bg-brand-50 text-brand" : "border-mist bg-white hover:border-brand/30")}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
              <I className="h-6 w-6" />{KIND_LABEL[k]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="عنوان العرض" name="title" error={f.title} required hint="اكتب عنواناً واضحاً، مثال: «ثلاجة سامسونج 21 قدم»">
        <Input id="title" name="title" defaultValue={p?.title} maxLength={120} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="التصنيف" name="categoryId" error={f.categoryId} required>
          <Select id="categoryId" name="categoryId" value={cat} onChange={(e) => setCat(Number(e.target.value) || "")} required>
            <option value="">اختر التصنيف</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
          </Select>
        </Field>
        <Field label="التصنيف الفرعي" name="subcategoryId" error={f.subcategoryId}>
          <Select id="subcategoryId" name="subcategoryId" defaultValue={p?.subcategory_id ?? ""} key={String(cat)} disabled={!subs.length}>
            <option value="">—</option>{subs.map((s) => <option key={s.id} value={s.id}>{s.name_ar}</option>)}
          </Select>
        </Field>
      </div>
      {stores.length > 0 && !p && (
        <Field label="النشر باسم" name="businessId">
          <Select id="businessId" name="businessId" defaultValue=""><option value="">حسابي الشخصي</option>{stores.map((s) => <option key={s.id} value={s.id}>متجر: {s.name}</option>)}</Select>
        </Field>
      )}
      <FormStatus state={state} />
      <Actions step={1} productId={p?.id} />
    </form>
  );
}

export function Step2({ p, maxImages }: { p: P; maxImages: number }) {
  const [state, action] = useActionState(saveStepAction, null);
  const [upState, upload] = useActionState(uploadImagesAction, null);
  const isService = p.kind === "service" || p.kind === "skill";
  const f = state?.fields ?? {};
  return (
    <div className="space-y-6">
      <section aria-labelledby="imgs">
        <h2 id="imgs" className="mb-1 text-sm font-semibold">الصور {!isService && <span className="text-red-600">*</span>}</h2>
        <p className="mb-3 text-xs text-charcoal/55">حتى {maxImages} صور (JPG / PNG / WEBP، 8MB كحد أقصى). الصورة الأولى هي الغلاف. نزيل بيانات الموقع (EXIF) تلقائياً.</p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {p.images.map((im, i) => (
            <div key={im.id} className="group relative overflow-hidden rounded-xl ring-1 ring-mist">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={im.url} alt={`صورة ${i + 1}`} className="aspect-square w-full object-cover" />
              {i === 0 && <span className="absolute start-1 top-1 rounded bg-gold px-1.5 text-[0.65rem] font-bold text-emerald-deep">الغلاف</span>}
              <div className="absolute inset-x-1 bottom-1 flex justify-between">
                {i > 0 && <form action={coverImageAction}><input type="hidden" name="imageId" value={im.id} /><input type="hidden" name="productId" value={p.id} />
                  <button className="grid h-7 w-7 place-items-center rounded-full bg-white/90 text-gold-dark" aria-label="اجعلها الغلاف" title="اجعلها الغلاف"><Star className="h-3.5 w-3.5" /></button></form>}
                <form action={removeImageAction} className="ms-auto"><input type="hidden" name="imageId" value={im.id} /><input type="hidden" name="productId" value={p.id} />
                  <button className="grid h-7 w-7 place-items-center rounded-full bg-white/90 text-red-600" aria-label="حذف الصورة"><Trash2 className="h-3.5 w-3.5" /></button></form>
              </div>
            </div>
          ))}
          {p.images.length < maxImages && (
            <form action={upload} className="contents">
              <input type="hidden" name="productId" value={p.id} />
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand/30 bg-brand-50/50 text-xs font-semibold text-brand hover:bg-brand-50">
                <ImagePlus className="h-6 w-6" />أضف صوراً
                <input type="file" name="images" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={(e) => e.currentTarget.form?.requestSubmit()} />
              </label>
            </form>
          )}
        </div>
        <div className="mt-2"><FormStatus state={upState} /></div>
      </section>
      <form action={action} className="space-y-5">
        <input type="hidden" name="productId" value={p.id} /><input type="hidden" name="step" value="2" />
        <Field label="الوصف" name="description" error={f.description} required hint="اذكر المواصفات، سبب التبادل، وأي عيوب بوضوح لبناء الثقة.">
          <Textarea id="description" name="description" defaultValue={p.description} rows={6} maxLength={5000} required />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="الحالة" name="condition" error={f.condition} required>
            <Select id="condition" name="condition" defaultValue={isService ? "not_applicable" : p.condition}>
              {(isService ? ["not_applicable"] : ["new", "like_new", "good", "needs_repair"]).map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}
            </Select>
          </Field>
          <Field label="الكمية المتاحة" name="quantity" error={f.quantity} hint="للمخزون التجاري أو المنتجات المتعددة">
            <Input id="quantity" name="quantity" type="number" min={1} defaultValue={p.quantity} />
          </Field>
        </div>
        <FormStatus state={state} />
        <Actions step={2} productId={p.id} />
      </form>
    </div>
  );
}

export function Step3({ p, cities }: { p: P; cities: City[] }) {
  const [state, action] = useActionState(saveStepAction, null);
  const [city, setCity] = useState<number | "">(p.city_id ?? "");
  const districts = cities.find((c) => c.id === city)?.districts ?? [];
  const f = state?.fields ?? {};
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="productId" value={p.id} /><input type="hidden" name="step" value="3" />
      <Field label="القيمة التقديرية (دينار ليبي)" name="estimatedValue" error={f.estimatedValue} required hint="تساعد في المطابقة فقط — ليست سعر بيع ولا رصيداً مالياً.">
        <Input id="estimatedValue" name="estimatedValue" type="number" min={0} step="1" inputMode="numeric" defaultValue={Number(p.estimated_value) || ""} required />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="المدينة" name="cityId" error={f.cityId} required>
          <Select id="cityId" name="cityId" value={city} onChange={(e) => setCity(Number(e.target.value) || "")} required>
            <option value="">اختر المدينة</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}
          </Select>
        </Field>
        <Field label="المنطقة" name="districtId" error={f.districtId}>
          <Select id="districtId" name="districtId" defaultValue={p.district_id ?? ""} key={String(city)} disabled={!districts.length}>
            <option value="">—</option>{districts.map((d) => <option key={d.id} value={d.id}>{d.name_ar}</option>)}
          </Select>
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="negotiable" defaultChecked={p.negotiable} className="h-4 w-4 accent-brand" />العرض قابل للتفاوض</label>
      <FormStatus state={state} />
      <Actions step={3} productId={p.id} />
    </form>
  );
}

export function Step4({ p, cats }: { p: P; cats: Category[] }) {
  const [state, action] = useActionState(saveStepAction, null);
  const wantedCats = new Set(p.wanted.map((w) => w.category_id).filter(Boolean));
  const keywords = p.wanted.find((w) => w.keywords)?.keywords ?? "";
  const f = state?.fields ?? {};
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="productId" value={p.id} /><input type="hidden" name="step" value="4" />
      <Field label="ماذا تريد مقابل هذا العرض؟" name="wantedDescription" error={f.wantedDescription} hint="صِف ما تبحث عنه بكلماتك — نستخدمه في المطابقة الذكية.">
        <Textarea id="wantedDescription" name="wantedDescription" defaultValue={p.wanted_description ?? ""} maxLength={1000} rows={3} placeholder="مثال: أبحث عن لابتوب للتصميم أو شاشة كبيرة" />
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">تصنيفات أقبلها (حتى 5)</legend>
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <label key={c.id} className="cursor-pointer">
              <input type="checkbox" name="wantedCategoryIds" value={c.id} defaultChecked={wantedCats.has(c.id)} className="peer sr-only" />
              <span className="inline-block rounded-full border border-charcoal/15 bg-white px-3 py-1.5 text-sm peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-gold">{c.name_ar}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="كلمات مفتاحية لما تريده" name="wantedKeywords" hint="افصل بينها بمسافة، مثال: ثلاجة غسالة مكيف">
        <Input id="wantedKeywords" name="wantedKeywords" defaultValue={keywords} maxLength={200} />
      </Field>
      <fieldset className="space-y-3 rounded-2xl bg-ivory p-4">
        <legend className="px-1 text-sm font-semibold">أنواع التبادل المقبولة</legend>
        <Check2 name="acceptsDirect" checked={p.accepts_direct} title="التبادل المباشر" desc="منتج مقابل منتج أو خدمة بيني وبين طرف آخر." />
        <Check2 name="acceptsCashDifference" checked={p.accepts_cash_difference} title="أقبل فرق قيمة اختياري" desc="يمكن إضافة مبلغ نقدي يُتفق عليه مباشرة بين الطرفين — المنصة لا تستلم ولا تحتفظ بأي مبالغ." />
        <Check2 name="acceptsMultiParty" checked={p.accepts_multi_party} title="أقبل دائرة عكاظ (3 أطراف أو أكثر)" desc="نقترح سلسلة تبادل يحصل فيها كل طرف على ما يحتاجه." />
      </fieldset>
      <FormStatus state={state} />
      <Actions step={4} productId={p.id} />
    </form>
  );
}

function Check2({ name, checked, title, desc }: { name: string; checked: boolean; title: string; desc: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 h-4 w-4 accent-brand" />
      <span><span className="block font-semibold">{title}</span><span className="text-sm text-charcoal/60">{desc}</span></span>
    </label>
  );
}

export function Step5({ p, cats, cities }: { p: P; cats: Category[]; cities: City[] }) {
  const [state, action] = useActionState(publishAction, null);
  const cat = cats.find((c) => c.id === p.category_id);
  const city = cities.find((c) => c.id === p.city_id);
  const rows: [string, string, number][] = [
    ["نوع العرض", KIND_LABEL[p.kind], 1], ["العنوان", p.title, 1], ["التصنيف", cat?.name_ar ?? "—", 1],
    ["الوصف", p.description || "—", 2], ["الحالة", CONDITION_LABEL[p.condition], 2], ["الصور", `${p.images.length} صورة`, 2],
    ["القيمة التقديرية", lyd(p.estimated_value), 3], ["المدينة", city?.name_ar ?? "—", 3],
    ["المطلوب مقابله", p.wanted_description || p.wanted.map((w) => cats.find((c) => c.id === w.category_id)?.name_ar ?? w.keywords).join("، ") || "—", 4],
    ["أنواع التبادل", [p.accepts_direct && "مباشر", p.accepts_cash_difference && "فرق قيمة", p.accepts_multi_party && "دائرة عكاظ"].filter(Boolean).join("، "), 4],
  ];
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="productId" value={p.id} />
      {p.images[0] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.images[0].url} alt="" className="aspect-[16/9] w-full rounded-2xl object-cover" />}
      <dl className="divide-y divide-mist rounded-2xl border border-mist bg-white">
        {rows.map(([k, v, s]) => (
          <div key={k} className="flex items-start justify-between gap-4 px-4 py-3">
            <dt className="w-32 shrink-0 text-sm text-charcoal/55">{k}</dt>
            <dd className="line-clamp-3 flex-1 text-sm font-semibold">{v}</dd>
            <Link href={`/products/${p.id}/edit?step=${s}`} className="text-xs font-semibold text-brand hover:underline">تعديل</Link>
          </div>
        ))}
      </dl>
      <Alert tone="info">بالنشر، تؤكد أن العرض حقيقي ومملوك لك، وأنه لا يخالف <Link href="/prohibited" className="font-bold underline">قائمة السلع المحظورة</Link> و<Link href="/terms" className="font-bold underline">شروط الاستخدام</Link>.</Alert>
      <FormStatus state={state} />
      <div className="flex justify-between border-t border-mist pt-5">
        <Link href={`/products/${p.id}/edit?step=4`} className={btn("ghost")}>السابق</Link>
        {["draft", "archived"].includes(p.status)
          ? <SubmitButton variant="gold" size="lg" pendingText="جارٍ النشر…">نشر العرض</SubmitButton>
          : <Link href={`/products/${p.id}`} className={btn("primary", "lg")}>تم — عرض الصفحة</Link>}
      </div>
    </form>
  );
}
