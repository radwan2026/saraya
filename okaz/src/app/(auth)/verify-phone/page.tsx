import { redirect } from "next/navigation";
import { requireUser } from "@/server/web";
import { displayPhone } from "@/server/lib/phone";
import { AuthShell } from "../Shell";
import { VerifyPhone } from "../AuthForms";
export const metadata = { title: "توثيق رقم الهاتف" };
export default async function Verify({ searchParams }: { searchParams: Promise<{ send?: string }> }) {
  const actor = await requireUser();
  if (actor.phoneVerified) redirect("/dashboard");
  return <AuthShell title="وثّق رقم هاتفك" subtitle="التوثيق يمنحك شارة «هاتف موثق» ويتيح لك النشر وتقديم العروض"><VerifyPhone autoSend={(await searchParams).send === "1"} phone={displayPhone(actor.phone)} /></AuthShell>;
}
