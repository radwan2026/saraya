import Link from "next/link";
import { load } from "@/server/web";
import { listUsers } from "@/server/services/admin";
import { userStatusAction, verifyPhoneManualAction } from "@/app/actions/admin";
import { PageHeader, Badge, Input, Select } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { ACCOUNT_LABEL, dateAr, timeAgo } from "@/lib/format";
import { requireStaffPerm, Table, Td, Filters, Pager, qs } from "../_lib";

const ST: Record<string, [string, string]> = { active: ["نشط", "green"], suspended: ["موقوف", "gold"], banned: ["محظور", "red"] };
export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; type?: string; page?: string }> }) {
  await requireStaffPerm("users.manage");
  const sp = await searchParams; const page = Number(sp.page) || 1;
  const rows = await load((q) => listUsers(q, { ...sp, page }));
  return (
    <>
      <PageHeader title="المستخدمون" subtitle={`${rows[0]?.total ?? 0} حساب`} />
      <Filters>
        <Input name="q" defaultValue={sp.q} placeholder="الاسم أو رقم الهاتف" className="max-w-xs" aria-label="بحث" />
        <Select name="status" defaultValue={sp.status ?? ""} className="max-w-[10rem]" aria-label="الحالة"><option value="">كل الحالات</option>{Object.entries(ST).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</Select>
        <Select name="type" defaultValue={sp.type ?? ""} className="max-w-[10rem]" aria-label="النوع"><option value="">كل الأنواع</option>{Object.entries(ACCOUNT_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
      </Filters>
      <Table head={["المستخدم", "الهاتف", "النوع", "الحالة", "عروض", "التسجيل / آخر نشاط", "إجراءات"]} empty={!rows.length}>
        {rows.map((u) => (
          <tr key={u.id}>
            <Td><Link href={`/users/${u.id}`} className="font-semibold text-brand hover:underline">{u.display_name}</Link>
              <div className="mt-1 flex flex-wrap gap-1">{u.is_demo && <Badge tone="gold">تجريبي</Badge>}{u.roles.map((r) => <Badge key={r} tone="dark">{r}</Badge>)}</div></Td>
            <Td><span dir="ltr">{u.phone}</span>{u.phone_verified ? <Badge tone="green" className="ms-1">موثق</Badge> :
              <form action={verifyPhoneManualAction} className="mt-1"><input type="hidden" name="userId" value={u.id} /><ConfirmSubmit size="sm" variant="ghost" title="توثيق الهاتف يدوياً؟" body="استخدم هذا فقط بعد التحقق من الرقم بطريقة موثوقة.">توثيق يدوي</ConfirmSubmit></form>}</Td>
            <Td>{ACCOUNT_LABEL[u.account_type]}</Td>
            <Td><Badge tone={ST[u.status][1]}>{ST[u.status][0]}</Badge></Td>
            <Td>{u.products}</Td>
            <Td>{dateAr(u.created_at)}<br /><span className="text-xs text-charcoal/50">{u.last_seen_at ? timeAgo(u.last_seen_at) : "—"}</span></Td>
            <Td>
              <form action={userStatusAction} className="flex flex-wrap items-center gap-1">
                <input type="hidden" name="userId" value={u.id} />
                <input name="reason" placeholder="السبب" required className="h-9 w-28 rounded-lg border border-mist px-2 text-xs" aria-label="سبب الإجراء" />
                {u.status !== "active" && <button name="status" value="active" className="h-9 rounded-lg bg-brand-50 px-2 text-xs font-semibold text-brand">تفعيل</button>}
                {u.status === "active" && <button name="status" value="suspended" className="h-9 rounded-lg bg-gold/20 px-2 text-xs font-semibold text-gold-dark">إيقاف</button>}
                {u.status !== "banned" && <button name="status" value="banned" className="h-9 rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-700">حظر</button>}
              </form>
            </Td>
          </tr>
        ))}
      </Table>
      <Pager page={page} total={rows[0]?.total ?? 0} base={`/admin/users${qs({ q: sp.q, status: sp.status, type: sp.type })}`} />
    </>
  );
}
