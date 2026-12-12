import Link from "next/link";
import { ArrowRight, Ban, Users } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { getConversation, getMessages, markRead } from "@/server/services/messages";
import { Avatar, Alert } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { ReportDialog } from "@/components/ReportDialog";
import { blockAction } from "@/app/actions/social";
import { Chat } from "./Chat";

export const metadata = { title: "محادثة" };

export default async function Conversation({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireUser();
  const { id } = await params;
  const d = await load(async (q) => {
    const c = await getConversation(q, actor, id);
    const msgs = await getMessages(q, actor, id);
    if (c.isMember) await markRead(q, actor, id);
    return { c, msgs };
  });
  const { c } = d;
  const other = c.others[0];
  const title = c.group_id ? `دائرة عكاظ (${c.members.length} أطراف)` : other?.name ?? "محادثة";
  const othersRead = Object.fromEntries(c.others.map((o) => [o.user_id, o.last_read_at ? new Date(o.last_read_at).toISOString() : null]));
  return (
    <div className="mx-auto flex h-[calc(100dvh-8.5rem)] max-w-3xl flex-col px-0 md:h-[calc(100dvh-7.5rem)] md:px-4 md:py-4">
      <div className="flex items-center gap-3 border-b border-mist bg-white px-4 py-3 md:rounded-t-2xl">
        <Link href="/messages" aria-label="رجوع" className="text-charcoal/60"><ArrowRight className="h-5 w-5" /></Link>
        {c.group_id ? <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 text-brand"><Users className="h-5 w-5" /></span> : <Avatar name={title} src={other?.avatar_url} size={40} />}
        <div className="min-w-0 flex-1">
          {c.group_id || !other ? <p className="font-bold">{title}</p> : <Link href={`/users/${other.user_id}`} className="font-bold hover:text-brand">{title}</Link>}
          {c.product_id && <Link href={`/products/${c.product_id}`} className="block truncate text-xs text-gold-dark">بخصوص: {c.product_title}</Link>}
          {c.transaction_id && <Link href={`/transactions/${c.transaction_id}`} className="block text-xs text-brand">عرض عملية التبادل</Link>}
        </div>
        {c.isMember && !c.group_id && other && (
          <div className="flex items-center gap-1">
            <ReportDialog targetType="conversation" targetId={c.id} compact label="إبلاغ" />
            <form action={blockAction}><input type="hidden" name="userId" value={other.user_id} /><input type="hidden" name="block" value={c.iBlocked ? "0" : "1"} /><input type="hidden" name="back" value={`/messages/${c.id}`} />
              <ConfirmSubmit variant="ghost" size="sm" danger={!c.iBlocked} title={c.iBlocked ? "إلغاء الحظر؟" : `حظر ${other.name}؟`} body={c.iBlocked ? undefined : "لن يتمكن من مراسلتك أو تقديم عروض لك."} confirmText={c.iBlocked ? "إلغاء الحظر" : "حظر"}>
                <Ban className="h-4 w-4" />{c.iBlocked ? "إلغاء الحظر" : "حظر"}</ConfirmSubmit></form>
          </div>
        )}
      </div>
      {!c.isMember && <Alert tone="warn" className="m-3">عرض إداري للمحادثة بسبب بلاغ مفتوح — للقراءة فقط.</Alert>}
      <Chat conversationId={c.id} me={actor.id} initial={d.msgs.map((m) => ({ ...m, created_at: new Date(m.created_at).toISOString() }))}
        names={Object.fromEntries(c.members.map((m) => [m.user_id, m.name]))} othersRead={othersRead} blocked={c.blocked} readOnly={!c.isMember} isGroup={!!c.group_id} />
    </div>
  );
}
