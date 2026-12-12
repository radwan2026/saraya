import { load } from "@/server/web";
import { getSettings, SETTING_LABELS, DEFAULT_SETTINGS, type PlatformSettings } from "@/server/services/settings";
import { settingsAction } from "@/app/actions/admin";
import { PageHeader, Card, Field, Input, Alert } from "@/components/ui";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm } from "../_lib";

export default async function Settings() {
  await requireStaffPerm("settings.manage");
  const s = await load((q) => getSettings(q));
  const keys = Object.keys(DEFAULT_SETTINGS) as (keyof PlatformSettings)[];
  return (
    <>
      <PageHeader title="إعدادات المنصة" subtitle="رسوم الخدمات تُعدّل من «الباقات والاشتراكات»" />
      <Alert tone="info" className="mb-4">عكاظ لا تفرض عمولة على التبادل ولا تحتفظ بأموال المستخدمين. القيمة التقديرية للعروض استرشادية فقط.</Alert>
      <Card className="p-5">
        <ActionForm action={settingsAction} submit="حفظ الإعدادات">
          {keys.map((k) => typeof DEFAULT_SETTINGS[k] === "boolean" ? (
            <label key={k} className="flex items-center gap-3 rounded-xl bg-ivory p-3 text-sm"><input type="checkbox" name={k} defaultChecked={s[k] as boolean} className="h-4 w-4 accent-brand" />{SETTING_LABELS[k]}</label>
          ) : (
            <Field key={k} label={SETTING_LABELS[k]} name={k}><Input id={k} name={k} type={typeof DEFAULT_SETTINGS[k] === "number" ? "number" : "text"} min={0} defaultValue={String(s[k])} /></Field>
          ))}
        </ActionForm>
      </Card>
    </>
  );
}
