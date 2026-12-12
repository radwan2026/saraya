import { load } from "@/server/web";
import { listStaff, listRoles, listPermissions } from "@/server/services/admin";
import { grantRoleAction, revokeRoleAction, rolePermissionsAction } from "@/app/actions/admin";
import { PageHeader, Card, Input, Select, Badge } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { dateAr } from "@/lib/format";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm, Table, Td } from "../_lib";

export default async function Staff() {
  const me = await requireStaffPerm("admins.manage");
  const d = await load(async (q) => ({ staff: await listStaff(q), roles: await listRoles(q), perms: await listPermissions(q) }));
  return (
    <>
      <PageHeader title="المشرفون والصلاحيات" subtitle="متاح للمدير العام فقط — كل تغيير يُسجّل في سجل التدقيق" />
      <Card className="mb-6 p-5"><h2 className="mb-3 font-bold">منح دور إداري</h2>
        <ActionForm action={grantRoleAction} submit="منح" className="flex flex-wrap items-end gap-2">
          <Input name="phone" placeholder="هاتف المستخدم 09XXXXXXXX" dir="ltr" required className="max-w-[14rem]" aria-label="الهاتف" />
          <Select name="role" className="max-w-[12rem]" aria-label="الدور">{d.roles.map((r) => <option key={r.code} value={r.code}>{r.name_ar}</option>)}</Select>
        </ActionForm></Card>
      <Table head={["العضو", "الهاتف", "الدور", "منذ", ""]}>
        {d.staff.map((s) => (
          <tr key={s.user_id + s.role}><Td className="font-semibold">{s.name}</Td><Td dir="ltr">{s.phone}</Td><Td><Badge tone="dark">{s.role_name}</Badge></Td><Td>{dateAr(s.created_at)}</Td>
            <Td>{!(s.user_id === me.id && s.role === "super_admin") && <form action={revokeRoleAction}><input type="hidden" name="userId" value={s.user_id} /><input type="hidden" name="role" value={s.role} />
              <ConfirmSubmit size="sm" variant="ghost" danger title={`سحب دور ${s.role_name} من ${s.name}؟`} confirmText="سحب">سحب</ConfirmSubmit></form>}</Td></tr>
        ))}
      </Table>
      <h2 className="mb-3 mt-8 text-lg font-bold">صلاحيات الأدوار</h2>
      <div className="grid gap-4 xl:grid-cols-3">
        {d.roles.map((r) => (
          <Card key={r.id} className="p-5">
            <h3 className="mb-3 font-bold">{r.name_ar} <span className="text-xs font-normal text-charcoal/50" dir="ltr">{r.code}</span></h3>
            {r.code === "super_admin" ? <p className="text-sm text-charcoal/60">جميع الصلاحيات (ثابتة).</p> : (
              <ActionForm action={rolePermissionsAction} submit="حفظ الصلاحيات" variant="outline">
                <input type="hidden" name="roleId" value={r.id} />
                <div className="space-y-1.5">{d.perms.map((p) => (
                  <label key={p.code} className="flex items-start gap-2 text-sm"><input type="checkbox" name="perm" value={p.code} defaultChecked={r.permissions.includes(p.code)} className="mt-1 accent-brand" />{p.description}</label>))}</div>
              </ActionForm>)}
          </Card>
        ))}
      </div>
    </>
  );
}
