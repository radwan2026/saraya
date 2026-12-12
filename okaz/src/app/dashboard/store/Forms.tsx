"use client";
import { useActionState, useState } from "react";
import { createStoreAction, updateStoreAction, addMemberAction, requestPlanAction } from "@/app/actions/stores";
import { SubmitButton, FormStatus } from "@/components/ui/client";
import { Field, Input, Select, Textarea } from "@/components/ui";
import type { City } from "@/server/services/taxonomy";

type S = { id: string; name: string; description: string | null; city_id: number | null; district_id: number | null; address: string | null; public_phone: string | null;
  public_email: string | null; website: string | null; commercial_register_no: string | null };

export function StoreForm({ store, cities }: { store?: S; cities: City[] }) {
  const [state, action] = useActionState(store ? updateStoreAction : createStoreAction, null);
  const [city, setCity] = useState<number | "">(store?.city_id ?? "");
  const f = state?.fields ?? {};
  return (
    <form action={action} className="space-y-4">
      {store && <input type="hidden" name="businessId" value={store.id} />}
      {!store && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نوع النشاط" name="kind"><Select id="kind" name="kind"><option value="merchant">تاجر / متجر</option><option value="company">شركة (B2B)</option></Select></Field>
          <Field label="رابط المتجر" name="slug" error={f.slug} hint="okaz.ly/stores/الرابط — أحرف إنجليزية"><Input id="slug" name="slug" dir="ltr" required pattern="[a-z0-9-]{3,60}" placeholder="my-store" /></Field>
        </div>
      )}
      <Field label="اسم المتجر / الشركة" name="name" error={f.name} required><Input id="name" name="name" defaultValue={store?.name} required maxLength={80} /></Field>
      <Field label="الوصف" name="description" error={f.description}><Textarea id="description" name="description" defaultValue={store?.description ?? ""} maxLength={2000} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="المدينة" name="cityId"><Select id="cityId" name="cityId" value={city} onChange={(e) => setCity(Number(e.target.value) || "")}><option value="">—</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}</Select></Field>
        <Field label="المنطقة" name="districtId"><Select id="districtId" name="districtId" defaultValue={store?.district_id ?? ""} key={String(city)}><option value="">—</option>{cities.find((c) => c.id === city)?.districts.map((d) => <option key={d.id} value={d.id}>{d.name_ar}</option>)}</Select></Field>
        <Field label="العنوان" name="address"><Input id="address" name="address" defaultValue={store?.address ?? ""} maxLength={200} /></Field>
        <Field label="هاتف عام للتواصل" name="publicPhone"><Input id="publicPhone" name="publicPhone" defaultValue={store?.public_phone ?? ""} dir="ltr" maxLength={30} /></Field>
        <Field label="بريد إلكتروني" name="publicEmail" error={f.publicEmail}><Input id="publicEmail" name="publicEmail" type="email" defaultValue={store?.public_email ?? ""} dir="ltr" /></Field>
        <Field label="الموقع الإلكتروني" name="website" error={f.website}><Input id="website" name="website" type="url" defaultValue={store?.website ?? ""} dir="ltr" placeholder="https://" /></Field>
        <Field label="رقم السجل التجاري" name="commercialRegisterNo" hint="مطلوب لطلب التوثيق"><Input id="commercialRegisterNo" name="commercialRegisterNo" defaultValue={store?.commercial_register_no ?? ""} maxLength={60} /></Field>
      </div>
      {store && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="شعار المتجر" name="logo"><Input id="logo" name="logo" type="file" accept="image/*" className="py-2" /></Field>
        <Field label="صورة الغلاف" name="cover"><Input id="cover" name="cover" type="file" accept="image/*" className="py-2" /></Field>
      </div>}
      <FormStatus state={state} />
      <SubmitButton>{store ? "حفظ بيانات المتجر" : "إنشاء المتجر"}</SubmitButton>
    </form>
  );
}

export function MemberForm({ businessId }: { businessId: string }) {
  const [state, action] = useActionState(addMemberAction, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="businessId" value={businessId} />
      <div className="flex-1"><Field label="هاتف العضو (مسجل في عكاظ)" name="phone" error={state?.fields?.phone}><Input id="phone" name="phone" dir="ltr" placeholder="09XXXXXXXX" required /></Field></div>
      <div><Field label="الصلاحية" name="role"><Select id="role" name="role"><option value="staff">موظف (عرض فقط)</option><option value="manager">مدير (إدارة العروض)</option></Select></Field></div>
      <SubmitButton>إضافة</SubmitButton>
      <div className="w-full"><FormStatus state={state?.fields ? null : state} /></div>
    </form>
  );
}

export function PlanForm({ businessId, plans }: { businessId: string; plans: { code: string; name_ar: string; price: string; features: string[] }[] }) {
  const [state, action] = useActionState(requestPlanAction, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="businessId" value={businessId} />
      <div className="grid gap-3 md:grid-cols-3">
        {plans.map((p, i) => (
          <label key={p.code} className="cursor-pointer rounded-2xl border-2 border-mist p-4 has-[:checked]:border-brand has-[:checked]:bg-brand-50">
            <input type="radio" name="plan" value={p.code} defaultChecked={i === 0} className="accent-brand" />
            <p className="mt-1 font-bold">{p.name_ar}</p><p className="text-xl font-bold text-brand">{p.price} د.ل <span className="text-xs font-normal text-charcoal/55">/ شهر</span></p>
            <ul className="mt-2 space-y-1 text-xs text-charcoal/70">{p.features.map((f) => <li key={f}>✓ {f}</li>)}</ul>
          </label>
        ))}
      </div>
      <p className="text-xs text-charcoal/60">الدفع يدوي حالياً (تحويل بنكي أو نقداً) ويُفعّل الاشتراك بعد تأكيد فريق عكاظ — لا توجد عملية دفع إلكتروني.</p>
      <FormStatus state={state} />
      <SubmitButton variant="gold">طلب الاشتراك</SubmitButton>
    </form>
  );
}
