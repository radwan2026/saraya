"use client";
import { useActionState, useState } from "react";
import { updateProfileAction, changePasswordAction } from "@/app/actions/auth";
import { SubmitButton, FormStatus } from "@/components/ui/client";
import { Field, Input, Select, Textarea } from "@/components/ui";
import type { City } from "@/server/services/taxonomy";

export function ProfileForm({ p, cities }: { p: { display_name: string; bio: string | null; city_id: number | null; district_id: number | null; show_phone: boolean }; cities: City[] }) {
  const [state, action] = useActionState(updateProfileAction, null);
  const [city, setCity] = useState<number | "">(p.city_id ?? "");
  const f = state?.fields ?? {};
  return (
    <form action={action} className="space-y-4">
      <Field label="الاسم الظاهر" name="displayName" error={f.displayName}><Input id="displayName" name="displayName" defaultValue={p.display_name} required maxLength={60} /></Field>
      <Field label="نبذة" name="bio" error={f.bio}><Textarea id="bio" name="bio" defaultValue={p.bio ?? ""} maxLength={500} rows={3} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="المدينة" name="cityId"><Select id="cityId" name="cityId" value={city} onChange={(e) => setCity(Number(e.target.value) || "")}><option value="">—</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name_ar}</option>)}</Select></Field>
        <Field label="المنطقة" name="districtId"><Select id="districtId" name="districtId" defaultValue={p.district_id ?? ""} key={String(city)}><option value="">—</option>{cities.find((c) => c.id === city)?.districts.map((d) => <option key={d.id} value={d.id}>{d.name_ar}</option>)}</Select></Field>
      </div>
      <Field label="الصورة الشخصية" name="avatar"><Input id="avatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp" className="py-2" /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="showPhone" defaultChecked={p.show_phone} className="h-4 w-4 accent-brand" />إظهار رقم هاتفي للمستخدمين المسجلين في صفحة عروضي</label>
      <FormStatus state={state} />
      <SubmitButton>حفظ التغييرات</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, null);
  return (
    <form action={action} className="space-y-4">
      <Field label="كلمة المرور الحالية" name="current" error={state?.fields?.current}><Input id="current" name="current" type="password" autoComplete="current-password" required /></Field>
      <Field label="كلمة المرور الجديدة" name="password" error={state?.fields?.password}><Input id="password" name="password" type="password" autoComplete="new-password" required /></Field>
      <FormStatus state={state?.fields ? null : state} />
      <SubmitButton variant="outline">تغيير كلمة المرور</SubmitButton>
    </form>
  );
}
