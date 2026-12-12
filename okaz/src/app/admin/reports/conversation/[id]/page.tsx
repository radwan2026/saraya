import { load } from "@/server/web";
import { getConversation, getMessages } from "@/server/services/messages";
import { audit } from "@/server/services/audit";
import { PageHeader, Alert, Card } from "@/components/ui";
import { dateAr } from "@/lib/format";
import { requireStaffPerm } from "../../../_lib";

/** Read-only view. RLS only returns rows when an open report exists on this conversation; every view is audit-logged. */
export default async function ReportedConversation({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaffPerm("reports.manage");
  const { id } = await params;
  const d = await load(async (q) => {
    const c = await getConversation(q, actor, id);
    const msgs = await getMessages(q, actor, id);
    await audit(q, actor, "conversation.view_reported", "conversation", id);
    return { c, msgs };
  });
  const names = Object.fromEntries(d.c.members.map((m) => [m.user_id, m.name]));
  return (
    <>
      <PageHeader title="محادثة مُبلّغ عنها" subtitle={d.c.members.map((m) => m.name).join(" ↔ ")} />
      <Alert tone="warn" className="mb-4">عرض للقراءة فقط لأغراض التحقق من البلاغ. تم تسجيل اطلاعك في سجل التدقيق.</Alert>
      <Card className="space-y-3 p-5">
        {d.msgs.length === 0 && <p className="text-charcoal/50">لا توجد رسائل</p>}
        {d.msgs.map((m) => (
          <div key={m.id} className="rounded-xl bg-ivory p-3">
            <p className="text-xs text-charcoal/55"><b>{names[m.sender_id] ?? "—"}</b> · {dateAr(m.created_at, true)}</p>
            {m.deleted ? <p className="italic text-charcoal/40">رسالة محذوفة</p> : <>{m.body && <p className="whitespace-pre-line">{m.body}</p>}{m.image_url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={m.image_url} alt="" className="mt-2 max-h-60 rounded-lg" />}</>}
          </div>
        ))}
      </Card>
    </>
  );
}
