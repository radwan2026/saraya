/**
 * SMS / OTP delivery. Providers:
 *  - console: development only. Code is logged and returned so the UI can show it.
 *  - http:    generic JSON POST gateway (configure SMS_HTTP_ENDPOINT / SMS_HTTP_TOKEN)
 *             — adapt the payload to the Libyan gateway you contract (e.g. Libyana / Almadar aggregators).
 */
export type SmsResult = { delivered: boolean; devCode?: string; provider: string };

export function smsProvider(): "console" | "http" {
  return process.env.OTP_PROVIDER === "http" ? "http" : "console";
}

export async function sendOtpSms(phone: string, code: string): Promise<SmsResult> {
  const provider = smsProvider();
  const text = `عكاظ: رمز التحقق الخاص بك هو ${code}. لا تشاركه مع أحد.`;
  if (provider === "console") {
    if (process.env.NODE_ENV === "production") {
      throw new Error("OTP_PROVIDER=console is not allowed in production. Configure an SMS gateway.");
    }
    console.info(`[otp:console] ${phone} → ${code}`);
    return { delivered: false, devCode: code, provider };
  }
  const endpoint = process.env.SMS_HTTP_ENDPOINT;
  if (!endpoint) throw new Error("SMS_HTTP_ENDPOINT is not configured");
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SMS_HTTP_TOKEN ?? ""}` },
    body: JSON.stringify({ to: phone, from: process.env.SMS_SENDER_ID || "OKAZ", text }),
  });
  if (!res.ok) throw new Error(`SMS gateway error ${res.status}`);
  return { delivered: true, provider };
}
