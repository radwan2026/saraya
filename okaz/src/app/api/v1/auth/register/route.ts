import { api, body } from "@/server/api";
import { registerUser, requestOtp } from "@/server/services/auth";
import { createSession, requestMeta } from "@/server/auth/session";
export const dynamic = "force-dynamic";

/** POST { phone, password, displayName, accountType, cityId? } → { userId, token, expiresIn, devCode? } */
export async function POST(req: Request) {
  const b = await body(req);
  const meta = await requestMeta();
  return api(async (q) => {
    const { userId, phone } = await registerUser(q, b, meta);
    const s = await createSession(q, userId, meta);
    const otp = await requestOtp(q, phone, "verify_phone");
    return { userId, token: s.token, expiresIn: s.maxAge, ...(otp.devCode ? { devCode: otp.devCode } : {}) };
  }, { auth: false, status: 201 });
}
