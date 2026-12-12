import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { requireUser, load } from "@/server/web";
import { getOwnProfile } from "@/server/services/users";
import { listCities } from "@/server/services/taxonomy";
import { listBlocked } from "@/server/services/messages";
import { displayPhone } from "@/server/lib/phone";
import { Card, PageHeader, btn } from "@/components/ui";
import { blockAction } from "@/app/actions/social";
import { logoutAction } from "@/app/actions/auth";
import { ProfileForm, PasswordForm } from "./Forms";
import { ACCOUNT_LABEL, dateAr } from "@/lib/format";

export const metadata = { title: "إعدادات الحساب" };
export default async function Settings() {
  const actor = await requireUser();
  const d = await load(async (q) => ({ p: await getOwnProfile(q, actor.id), cities: await listCities(q), blocked: await listBlocked(q, actor) }));
  return (
    <>
      <PageHeader title="إعدادات الحساب" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="mb-4 font-bold">الملف الشخصي</h2><ProfileForm p={d.p} cities={d.cities} /></Card>
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-3 font-bold">بيانات الحساب</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt>الهاتف</dt><dd dir="ltr" className="font-semibold">{displayPhone(d.p.phone)}</dd></div>
              <div className="flex justify-between"><dt>حالة التوثيق</dt><dd>{d.p.phone_verified_at ? <span className="inline-flex items-center gap-1 text-brand"><BadgeCheck className="h-4 w-4" />موثق</span> : <Link href="/verify-phone?send=1" className="font-bold text-gold-dark underline">وثّق الآن</Link>}</dd></div>
              <div className="flex justify-between"><dt>نوع الحساب</dt><dd>{ACCOUNT_LABEL[d.p.account_type]}</dd></div>
              <div className="flex justify-between"><dt>تاريخ الانضمام</dt><dd>{dateAr(d.p.created_at)}</dd></div>
            </dl>
            <Link href={`/users/${actor.id}`} className={btn("subtle", "sm", "mt-4")}>معاينة ملفي العام</Link>
          </Card>
          <Card className="p-5"><h2 className="mb-4 font-bold">كلمة المرور</h2><PasswordForm /></Card>
          <Card className="p-5">
            <h2 className="mb-3 font-bold">المستخدمون المحظورون</h2>
            {d.blocked.length ? <ul className="space-y-2">{d.blocked.map((b) => <li key={b.user_id} className="flex items-center justify-between text-sm">{b.name}
              <form action={blockAction}><input type="hidden" name="userId" value={b.user_id} /><input type="hidden" name="block" value="0" /><input type="hidden" name="back" value="/dashboard/settings" /><button className="text-brand underline">إلغاء الحظر</button></form></li>)}</ul>
              : <p className="text-sm text-charcoal/55">لا يوجد.</p>}
          </Card>
          <form action={logoutAction}><button className={btn("ghost", "md", "w-full text-red-700")}>تسجيل الخروج</button></form>
        </div>
      </div>
    </>
  );
}
