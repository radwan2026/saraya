import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { load } from "@/server/web";
import { listCategories } from "@/server/services/taxonomy";
import { CategoryIcon } from "@/components/CategoryIcon";
import { num } from "@/lib/format";

export const metadata = { title: "التصنيفات" };

export default async function Categories() {
  const { cats, counts } = await load(async (q) => {
    const [cats, rows] = await Promise.all([
      listCategories(q),
      q.many<{ category_id: number; n: string }>(`select category_id, count(*) as n from products where status = 'active' and deleted_at is null group by category_id`),
    ]);
    return { cats, counts: new Map(rows.map((r) => [r.category_id, Number(r.n)])) };
  });
  const groups = [
    ["منتجات وسلع", cats.filter((c) => !c.is_service)],
    ["خدمات ومهارات", cats.filter((c) => c.is_service)],
  ] as const;
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-8">
      <header className="relative overflow-hidden rounded-3xl bg-emerald-deep px-6 py-10 text-white md:px-10">
        <div aria-hidden className="pattern-okaz absolute inset-0 opacity-40" />
        <div className="relative">
          <h1 className="text-3xl font-bold md:text-4xl">التصنيفات</h1>
          <p className="mt-2 text-white/75">تصفّح كل ما يُعرض للتبادل في عكاظ — من الهواتف والأثاث إلى الخدمات والمهارات.</p>
        </div>
      </header>
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="mt-10">
          <h2 className="mb-4 text-xl font-bold text-emerald-deep md:text-2xl">{title}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((c) => (
              <li key={c.id} className="flex flex-col rounded-2xl bg-white p-5 shadow-card ring-1 ring-mist transition hover:shadow-lift">
                <Link href={`/explore?category=${c.slug}`} className="group flex items-center gap-4">
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-ivory text-brand ring-1 ring-gold/25 group-hover:bg-brand group-hover:text-white"><CategoryIcon name={c.icon} className="h-7 w-7" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-bold text-charcoal group-hover:text-brand">{c.name_ar}</span>
                    <span className="text-sm text-charcoal/55">{num(counts.get(c.id) ?? 0)} عرض متاح</span>
                  </span>
                  <ArrowLeft className="h-5 w-5 text-charcoal/30 group-hover:text-brand" />
                </Link>
                {c.subcategories.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-mist pt-4">
                    {c.subcategories.map((s) => (
                      <Link key={s.id} href={`/explore?category=${c.slug}&sub=${s.id}`} className="rounded-full bg-ivory px-3 py-1 text-xs font-semibold text-charcoal/75 hover:bg-brand-50 hover:text-brand">{s.name_ar}</Link>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
