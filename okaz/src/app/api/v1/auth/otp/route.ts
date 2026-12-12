import { api, body } from "@/server/api";
import { requestOtp } from "@/server/services/auth";
import { normalizeLibyanPhone } from "@/server/lib/phone";
import { invalid } from "@/server/errors";
export const dynamic = "force-dynamic";
/** POST { phone, purpose: "verify_phone" | "reset_password" } — sends an OTP via the configured SMS provider. */
export async function POST(req: Request) {
  const b = await body(req);
  return api(async (q) => {
    const phone = normalizeLibyanPhone(String(b.phone ?? ""));
    if (!phone) throw invalid("رقم الهاتف غير صالح");
    const purpose = b.purpose === "reset_password" ? "reset_password" : "verify_phone";
    const r = await requestOtp(q, phone, purpose);
    return { sent: true, ...(r.devCode ? { devCode: r.devCode } : {}) };
  }, { auth: false });
}
