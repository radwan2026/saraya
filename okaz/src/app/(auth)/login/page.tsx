import Link from "next/link";
import { redirect } from "next/navigation";
import { getActor } from "@/server/auth/session";
import { AuthShell } from "../Shell";
import { LoginForm } from "../AuthForms";
export const metadata = { title: "تسجيل الدخول" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next ?? "/dashboard";
  if (await getActor()) redirect(next.startsWith("/") ? next : "/");
  return <AuthShell title="تسجيل الدخول" subtitle="أهلاً بعودتك إلى عكاظ" footer={<>ليس لديك حساب؟ <Link href="/register" className="font-bold text-brand">أنشئ حساباً مجاناً</Link></>}><LoginForm next={next} /></AuthShell>;
}
