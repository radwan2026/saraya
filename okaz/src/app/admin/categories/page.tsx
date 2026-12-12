import { load } from "@/server/web";
import { categoryAction, toggleCategoryAction, addSubcategoryAction, toggleSubcategoryAction } from "@/app/actions/admin";
import { PageHeader, Card, Badge, Input, Field } from "@/components/ui";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm } from "../_lib";

type Cat = { id: number; name_ar: string; name_en: string; slug: string; icon: string; sort: number; is_service: boolean; is_active: boolean; products: number;
  subs: { id: number; name_ar: string; slug: string; is_active: boolean }[] };

function CatFields({ c }: { c?: Cat }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <Field label="الاسم بالعربية" name={`name_ar`}><Input name="name_ar" defaultValue={c?.name_ar} required /></Field>
      <Field label="الاسم بالإنجليزية" name="name_en"><Input name="name_en" defaultValue={c?.name_en} dir="ltr" required /></Field>
      <Field label="الرابط (slug)" name="slug"><Input name="slug" defaultValue={c?.slug} dir="ltr" required /></Field>
      <Field label="الأيقونة" name="icon" hint="اسم أيقونة Lucide مثل smartphone"><Input name="icon" defaultValue={c?.icon ?? "tag"} dir="ltr" /></Field>
      <Field label="الترتيب" name="sort"><Input name="sort" type="number" defaultValue={c?.sort ?? 0} /></Field>
      <label className="flex items-center gap-2 pt-7 text-sm"><input type="checkbox" name="is_service" defaultChecked={c?.is_service} className="accent-brand" />تصنيف خدمات</label>
    </div>
  );
}

export default async function AdminCategories() {
  await requireStaffPerm("categories.manage");
  const cats = await load((q) => q.many<Cat>(`select c.*, (select count(*) from products p where p.category_id = c.id and p.deleted_at is null)::int products,
      coalesce((select json_agg(json_build_object('id', s.id, 'name_ar', s.name_ar, 'slug', s.slug, 'is_active', s.is_active) order by s.id) from subcategories s where s.category_id = c.id), '[]') subs
    from categories c order by c.sort, c.id`));
  return (
    <>
      <PageHeader title="التصنيفات" subtitle="التعطيل يخفي التصنيف من النماذج والبحث دون حذف العروض المرتبطة" />
      <Card className="mb-6 p-5"><h2 className="mb-3 font-bold">إضافة تصنيف رئيسي</h2><ActionForm action={categoryAction} submit="إضافة"><CatFields /></ActionForm></Card>
      <div className="space-y-3">
        {cats.map((c) => (
          <details key={c.id} className="rounded-2xl bg-white shadow-card">
            <summary className="flex cursor-pointer items-center gap-3 p-4">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand"><CategoryIcon name={c.icon} className="h-5 w-5" /></span>
              <span className="font-bold">{c.name_ar}</span><span className="text-xs text-charcoal/50" dir="ltr">{c.slug}</span>
              <Badge tone={c.is_active ? "green" : "gray"}>{c.is_active ? "مفعل" : "معطل"}</Badge>{c.is_service && <Badge tone="blue">خدمات</Badge>}
              <span className="ms-auto text-sm text-charcoal/60">{c.products} عرض · {c.subs.length} فرعي</span>
            </summary>
            <div className="space-y-4 border-t border-mist p-4">
              <ActionForm action={categoryAction} submit="حفظ التعديلات" variant="outline"><CatFields c={c} /></ActionForm>
              <form action={toggleCategoryAction}><input type="hidden" name="id" value={c.id} /><button className="text-sm font-semibold text-brand underline">{c.is_active ? "تعطيل التصنيف" : "تفعيل التصنيف"}</button></form>
              <div>
                <h3 className="mb-2 text-sm font-bold">التصنيفات الفرعية</h3>
                <div className="mb-3 flex flex-wrap gap-2">{c.subs.map((s) => (
                  <form key={s.id} action={toggleSubcategoryAction}><input type="hidden" name="id" value={s.id} />
                    <button title={s.is_active ? "اضغط للتعطيل" : "اضغط للتفعيل"} className={`rounded-full px-3 py-1 text-xs font-semibold ${s.is_active ? "bg-brand-50 text-brand" : "bg-mist text-charcoal/40 line-through"}`}>{s.name_ar}</button></form>))}</div>
                <ActionForm action={addSubcategoryAction} submit="إضافة فرعي" variant="subtle" className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="categoryId" value={c.id} />
                  <Input name="name" placeholder="الاسم" required className="max-w-[12rem]" aria-label="اسم التصنيف الفرعي" />
                  <Input name="slug" placeholder="slug" dir="ltr" required className="max-w-[10rem]" aria-label="الرابط" />
                </ActionForm>
              </div>
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
