import Link from "next/link";
import { load } from "@/server/web";
import { adminAds } from "@/server/services/admin";
import { createBannerAction, adStatusAction } from "@/app/actions/admin";
import { PageHeader, Card, Field, Input, Select, Badge } from "@/components/ui";
import { dateAr } from "@/lib/format";
import { ActionForm } from "../ActionForm";
import { requireStaffPerm, Table, Td } from "../_lib";

const AS: Record<string, [string, string]> = { pending_payment: ["بانتظار الدفع", "gold"], active: ["نشط", "green"], expired: ["منتهي", "gray"], cancelled: ["ملغي", "red"] };
const PL: Record<string, string> = { featured_listing: "عرض مميز", home_banner: "بانر الرئيسية", category_sponsor: "راعي تصنيف" };
export default async function AdminAds() {
  await requireStaffPerm("ads.manage");
  const rows = await load((q) => adminAds(q));
  return (
    <>
      <PageHeader title="الإعلانات والعروض المميزة" />
      <Card className="mb-6 p-5">
        <h2 className="mb-3 font-bold">نشر بانر جديد</h2>
        <ActionForm action={createBannerAction} submit="نشر البانر">
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="العنوان" name="title"><Input name="title" required maxLength={100} /></Field>
            <Field label="الرابط" name="link_url" hint="مسار داخلي مثل /stores أو رابط https"><Input name="link_url" required dir="ltr" defaultValue="/" /></Field>
            <Field label="الموضع" name="placement"><Select name="placement"><option value="home_banner">بانر الرئيسية</option><option value="category_sponsor">راعي تصنيف</option></Select></Field>
            <Field label="المدة (أيام)" name="days"><Input name="days" type="number" min="1" max="365" defaultValue={7} required /></Field>
            <Field label="صورة (اختياري)" name="image"><Input name="image" type="file" accept="image/*" className="py-2" /></Field>
          </div>
        </ActionForm>
      </Card>
      <Table head={["الإعلان", "الموضع", "الباقة", "المدة", "الحالة", "إجراء"]} empty={!rows.length}>
        {rows.map((a) => (
          <tr key={a.id}>
            <Td>{a.product_id ? <Link href={`/products/${a.product_id}`} className="font-semibold text-brand hover:underline">{a.product_title}</Link> : <span className="font-semibold">{a.title}</span>}{a.link_url && <div className="text-xs text-charcoal/50" dir="ltr">{a.link_url}</div>}</Td>
            <Td>{PL[a.placement] ?? a.placement}</Td><Td>{a.plan_name ?? "—"}</Td>
            <Td className="text-xs">{a.starts_at ? `${dateAr(a.starts_at)} ← ${dateAr(a.ends_at)}` : "—"}</Td>
            <Td><Badge tone={AS[a.status]?.[1]}>{AS[a.status]?.[0] ?? a.status}</Badge></Td>
            <Td>{a.status === "active" && <form action={adStatusAction}><input type="hidden" name="id" value={a.id} /><button name="status" value="cancelled" className="h-9 rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-700">إيقاف</button></form>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
