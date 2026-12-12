import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set (>= 32 chars) in production");
    return "insecure-development-secret-do-not-use-in-prod";
  }
  return s;
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const hmac = (value: string) => createHmac("sha256", secret()).update(value).digest("hex");
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
export const otpCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a), bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
