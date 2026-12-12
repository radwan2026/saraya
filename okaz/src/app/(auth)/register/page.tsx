import Link from "next/link";
import { redirect } from "next/navigation";
import { getActor } from "@/server/auth/session";
import { guest } from "@/server/db";
import { listCities } from "@/server/services/taxonomy";
import { AuthShell } from "../Shell";
import { RegisterForm } from "../AuthForms";
export const metadata = { title: "إنشاء حساب" };
export default async function Register() {
  if (await getActor()) redirect("/dashboard");
  const cities = await guest((q) => listCities(q));
  return <AuthShell title="إنشاء حساب جديد" subtitle="مجاني — يستغرق أقل من دقيقة" footer={<>لديك حساب؟ <Link href="/login" className="font-bold text-brand">سجّل الدخول</Link></>}><RegisterForm cities={cities} /></AuthShell>;
}
