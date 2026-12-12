import Link from "next/link";
import { MessagesSquare, Users, ImageIcon } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { listConversations } from "@/server/services/messages";
import { Avatar, Empty, PageHeader, LinkButton } from "@/components/ui";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "الرسائل" };

export default async function Messages() {
  const actor = await requireUser();
  const list = await load((q) => listConversations(q, actor));
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader title="الرسائل" subtitle="محادثاتك المرتبطة بالعروض والعمليات" />
      {list.length === 0 ? <Empty icon={<MessagesSquare className="h-7 w-7" />} title="لا توجد محادثات بعد" body="ابدأ محادثة من صفحة أي عرض بالضغط على «راسل صاحب العرض»." action={<LinkButton href="/explore">تصفح العروض</LinkButton>} /> : (
        <ul className="divide-y divide-mist overflow-hidden rounded-2xl bg-white shadow-card">
          {list.map((c) => {
            const name = c.group_id ? `دائرة عكاظ (${c.others.length + 1} أطراف)` : c.others[0]?.name ?? "محادثة";
            return (
              <li key={c.id}>
                <Link href={`/messages/${c.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-ivory">
                  {c.group_id ? <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand"><Users className="h-5 w-5" /></span> : <Avatar name={name} src={c.others[0]?.avatar_url} size={44} />}
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center justify-between gap-2"><span className={`truncate ${c.unread ? "font-bold" : "font-semibold"}`}>{name}</span><span className="shrink-0 text-xs text-charcoal/50">{timeAgo(c.last_message_at ?? undefined)}</span></p>
                    {c.product_title && <p className="truncate text-xs text-gold-dark">بخصوص: {c.product_title}</p>}
                    <p className={`truncate text-sm ${c.unread ? "text-charcoal" : "text-charcoal/55"}`}>{c.last_has_image && !c.last_body ? <><ImageIcon className="me-1 inline h-3.5 w-3.5" />صورة</> : c.last_body ?? "لا توجد رسائل بعد"}</p>
                  </div>
                  {c.unread > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-gold px-1.5 text-xs font-bold text-emerald-deep">{c.unread}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
