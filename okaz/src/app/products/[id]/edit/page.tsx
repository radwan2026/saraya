import { requireUser, load } from "@/server/web";
import { assertCanEdit, getProduct } from "@/server/services/products";
import { listCategories, listCities } from "@/server/services/taxonomy";
import { getSettings } from "@/server/services/settings";
import { Step1, Step2, Step3, Step4, Step5, StepBar } from "@/components/wizard/Wizard";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "تعديل العرض" };

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  await requireUser();
  const { id } = await params;
  const step = Math.min(5, Math.max(1, Number((await searchParams).step) || 1));
  const d = await load(async (q, actor) => {
    await assertCanEdit(q, actor!, id);
    return { p: await getProduct(q, id, actor), cats: await listCategories(q), cities: await listCities(q), settings: await getSettings(q) };
  });
  const p = d.p as unknown as Parameters<typeof Step2>[0]["p"];
  const maxStep = d.p.status === "draft" ? d.p.draft_step : 5;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader title={d.p.status === "draft" ? "أكمل عرضك" : `تعديل: ${d.p.title}`} subtitle={d.p.status === "draft" ? "مسودة — محفوظة تلقائياً عند كل خطوة" : "التعديلات تظهر مباشرة في السوق"} />
      <StepBar step={step} productId={id} maxStep={maxStep} />
      <Card className="p-6">
        {step === 1 && <Step1 cats={d.cats} stores={[]} p={p} />}
        {step === 2 && <Step2 p={p} maxImages={d.settings.max_images_per_product} />}
        {step === 3 && <Step3 p={p} cities={d.cities} />}
        {step === 4 && <Step4 p={p} cats={d.cats} />}
        {step === 5 && <Step5 p={p} cats={d.cats} cities={d.cities} />}
      </Card>
    </div>
  );
}
