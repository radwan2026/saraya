import { AuthShell } from "../Shell";
import { ForgotPassword } from "../AuthForms";
export const metadata = { title: "استعادة كلمة المرور" };
export default function Page() {
  return <AuthShell title="استعادة كلمة المرور" subtitle="سنرسل رمزاً إلى هاتفك المسجل"><ForgotPassword /></AuthShell>;
}
