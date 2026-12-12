import { load } from "@/server/web";
import { addCityAction, toggleCityAction, addDistrictAction } from "@/app/actions/admin";
import { PageHeader, Card, Input, Badge } from "@/components/ui";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm } from "../_lib";

export default async function AdminCities() {
  await requireStaffPerm("cities.manage");
  const cities = await load((q) => q.many<{ id: number; name_ar: string; name_en: string; slug: string; is_active: boolean; districts: string[]; products: number }>(
    `select c.id, c.name_ar, c.name_en, c.slug, c.is_active, array(select d.name_ar from districts d where d.city_id = c.id order by d.name_ar) districts,
       (select count(*) from products p where p.city_id = c.id and p.deleted_at is null)::int products from cities c order by c.sort, c.id`));
  return (
    <>
      <PageHeader title="المدن والمناطق" />
      <Card className="mb-6 p-5"><h2 className="mb-3 font-bold">إضافة مدينة</h2>
        <ActionForm action={addCityAction} submit="إضافة" className="flex flex-wrap items-end gap-2">
          <Input name="name_ar" placeholder="الاسم بالعربية" required className="max-w-[12rem]" aria-label="الاسم بالعربية" />
          <Input name="name_en" placeholder="English name" dir="ltr" required className="max-w-[12rem]" aria-label="الاسم بالإنجليزية" />
          <Input name="slug" placeholder="slug" dir="ltr" required className="max-w-[10rem]" aria-label="الرابط" />
        </ActionForm></Card>
      <div className="grid gap-3 md:grid-cols-2">
        {cities.map((c) => (
          <Card key={c.id} className="p-4">
            <div className="flex items-center gap-2"><h3 className="font-bold">{c.name_ar}</h3><span className="text-xs text-charcoal/50" dir="ltr">{c.name_en}</span>
              <Badge tone={c.is_active ? "green" : "gray"}>{c.is_active ? "مفعلة" : "معطلة"}</Badge><span className="ms-auto text-xs text-charcoal/60">{c.products} عرض</span></div>
            <p className="mt-2 text-sm text-charcoal/70">{c.districts.join("، ") || "لا توجد مناطق"}</p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <ActionForm action={addDistrictAction} submit="إضافة منطقة" variant="subtle" className="flex items-end gap-2">
                <input type="hidden" name="cityId" value={c.id} /><Input name="name" placeholder="اسم المنطقة" required className="max-w-[10rem]" aria-label="اسم المنطقة" />
              </ActionForm>
              <form action={toggleCityAction}><input type="hidden" name="id" value={c.id} /><button className="h-11 text-sm font-semibold text-brand underline">{c.is_active ? "تعطيل" : "تفعيل"}</button></form>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
