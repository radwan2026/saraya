import { api, body } from "@/server/api";
import { loginUser } from "@/server/services/auth";
import { createSession, requestMeta } from "@/server/auth/session";
export const dynamic = "force-dynamic";

/** POST { phone, password } → { token, expiresIn }. Send the token as `Authorization: Bearer <token>`. */
export async function POST(req: Request) {
  const b = await body(req);
  const meta = await requestMeta();
  return api(async (q) => {
    const { userId } = await loginUser(q, b, meta);
    const s = await createSession(q, userId, meta);
    return { token: s.token, expiresIn: s.maxAge };
  }, { auth: false });
}
