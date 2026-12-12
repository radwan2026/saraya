import { requireUser, load } from "@/server/web";
import { listSaved } from "@/server/services/products";
import { ProductGrid } from "@/components/ProductCard";
import { Empty, PageHeader, LinkButton } from "@/components/ui";
export const metadata = { title: "المحفوظات" };
export default async function Saved() {
  const actor = await requireUser();
  const items = await load((q) => listSaved(q, actor));
  return <><PageHeader title="المنتجات المحفوظة" />{items.length ? <ProductGrid items={items} signedIn /> : <Empty title="لم تحفظ أي عرض بعد" body="اضغط «حفظ» في صفحة أي عرض للرجوع إليه لاحقاً." action={<LinkButton href="/explore">تصفح السوق</LinkButton>} />}</>;
}
