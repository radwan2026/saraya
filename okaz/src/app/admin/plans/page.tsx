import { load } from "@/server/web";
import { listPlans } from "@/server/services/monetization";
import { updatePlanAction } from "@/app/actions/admin";
import { PageHeader, Card, Field, Input, Textarea, Badge, Alert } from "@/components/ui";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm } from "../_lib";

const KIND: Record<string, string> = { featured: "تمييز عرض", store: "متجر", enterprise: "شركات" };
export default async function AdminPlans() {
  await requireStaffPerm("subscriptions.manage");
  const plans = await load((q) => listPlans(q, undefined, true));
  return (
    <>
      <PageHeader title="الباقات والاشتراكات" subtitle="الأسعار قابلة للتعديل وتنعكس فوراً على صفحات الأسعار وطلبات الشراء الجديدة" />
      <Alert tone="info" className="mb-5">لا توجد بوابة دفع مفعّلة. تُسجّل الطلبات كمدفوعات يدوية «غير معالجة إلكترونياً» وتُفعّل بعد تأكيد الإدارة.</Alert>
      <div className="grid gap-4 xl:grid-cols-2">
        {plans.map((p) => (
          <Card key={p.id} className="p-5">
            <div className="mb-3 flex items-center gap-2"><h2 className="font-bold">{p.name_ar}</h2><Badge>{KIND[p.kind] ?? p.kind}</Badge><span className="text-xs text-charcoal/50" dir="ltr">{p.code}</span>{!p.is_active && <Badge tone="gray">معطلة</Badge>}</div>
            <ActionForm action={updatePlanAction} submit="حفظ" variant="outline">
              <input type="hidden" name="id" value={p.id} />
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="الاسم" name="name_ar"><Input name="name_ar" defaultValue={p.name_ar} required /></Field>
                <Field label="السعر (د.ل)" name="price"><Input name="price" type="number" step="0.5" min="0" defaultValue={p.price} required /></Field>
                <Field label="المدة (أيام)" name="duration_days"><Input name="duration_days" type="number" min="1" defaultValue={p.duration_days} required /></Field>
                <Field label="حد العروض النشطة" name="max_active_listings" hint="فارغ = غير محدود"><Input name="max_active_listings" type="number" min="0" defaultValue={p.max_active_listings ?? ""} /></Field>
              </div>
              <Field label="المزايا (سطر لكل ميزة)" name="features"><Textarea name="features" defaultValue={p.features.join("\n")} className="min-h-[80px]" /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="is_active" defaultChecked={p.is_active} className="accent-brand" />الباقة متاحة للطلب</label>
            </ActionForm>
          </Card>
        ))}
      </div>
    </>
  );
}
