import Link from "next/link";
import { requireUser, load } from "@/server/web";
import { listCategories } from "@/server/services/taxonomy";
import { myStores } from "@/server/services/stores";
import { Step1, StepBar } from "@/components/wizard/Wizard";
import { Alert, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "أضف عرضاً" };

export default async function NewProduct() {
  await requireUser();
  const { cats, stores, actor, drafts } = await load(async (q, actor) => ({
    cats: await listCategories(q), stores: (await myStores(q, actor!)).map((s) => ({ id: s.id, name: s.name })), actor,
    drafts: await q.many<{ id: string; title: string; draft_step: number }>(`select id, title, draft_step from products where owner_id = $1 and status = 'draft' and deleted_at is null order by updated_at desc limit 3`, [actor!.id]),
  }));
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader title="اعرض ما لديك" subtitle="خمس خطوات قصيرة — يمكنك الحفظ كمسودة والعودة لاحقاً." />
      {!actor!.phoneVerified && <Alert tone="warn" className="mb-4">لنشر العرض يجب توثيق رقم هاتفك. <Link href="/verify-phone" className="font-bold underline">وثّق الآن</Link> — يمكنك البدء بالمسودة الآن.</Alert>}
      {drafts.length > 0 && (
        <Alert tone="info" className="mb-4">لديك مسودات غير مكتملة:{" "}
          {drafts.map((d, i) => <span key={d.id}>{i > 0 && "، "}<Link className="font-bold underline" href={`/products/${d.id}/edit?step=${d.draft_step}`}>{d.title}</Link></span>)}
        </Alert>
      )}
      <StepBar step={1} maxStep={1} />
      <Card className="p-6"><Step1 cats={cats} stores={stores} /></Card>
    </div>
  );
}
