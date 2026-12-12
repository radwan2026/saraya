import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { listNotifications } from "@/server/services/notifications";
import { Empty, PageHeader, btn, cx } from "@/components/ui";
import { readNotificationsAction } from "@/app/actions/social";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "الإشعارات" };
export default async function Notifications() {
  const actor = await requireUser();
  const items = await load((q) => listNotifications(q, actor.id));
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader title="الإشعارات" subtitle={unread ? `${unread} غير مقروء` : "لا جديد"} actions={unread > 0 && <form action={readNotificationsAction}><button className={btn("outline", "sm")}><CheckCheck className="h-4 w-4" />تحديد الكل كمقروء</button></form>} />
      {items.length === 0 ? <Empty icon={<Bell className="h-7 w-7" />} title="لا توجد إشعارات" body="سنُعلمك بالعروض والرسائل وتحديثات عمليات التبادل." /> : (
        <ul className="divide-y divide-mist overflow-hidden rounded-2xl bg-white shadow-card">
          {items.map((n) => (
            <li key={n.id} className={cx("flex items-start gap-3 px-4 py-3", !n.read_at && "bg-brand-50/50")}>
              <span className={cx("mt-2 h-2 w-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-gold")} aria-hidden />
              <div className="min-w-0 flex-1">
                {n.link ? <Link href={n.link} className="font-semibold hover:text-brand">{n.title}</Link> : <p className="font-semibold">{n.title}</p>}
                {n.body && <p className="text-sm text-charcoal/65">{n.body}</p>}
                <p className="text-xs text-charcoal/45">{timeAgo(n.created_at)}</p>
              </div>
              {!n.read_at && <form action={readNotificationsAction}><input type="hidden" name="id" value={n.id} /><button className="text-xs text-brand hover:underline">مقروء</button></form>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
