import { z } from "zod";
import type { Q } from "../db";
import { AppError, conflict, invalid } from "../errors";
import { enforceRateLimit } from "../ratelimit";
import { hashPassword, verifyPassword, dummyVerify } from "../auth/password";
import { hmac, otpCode, safeEqual } from "../lib/crypto";
import { sendOtpSms } from "../integrations/sms";
import { parse, passwordSchema, phoneSchema, text, optionalInt } from "../validation";
import type { Actor } from "../auth/actor";

export const registerSchema = z.object({
  displayName: text(60, 2, "الاسم يجب أن يكون حرفين على الأقل"),
  phone: phoneSchema,
  password: passwordSchema,
  accountType: z.enum(["individual", "merchant", "business"]).default("individual"),
  cityId: optionalInt,
  acceptTerms: z.literal(true, { message: "يجب الموافقة على شروط الاستخدام وسياسة الخصوصية" }),
});

export async function registerUser(q: Q, input: unknown, meta: { ip?: string | null } = {}) {
  enforceRateLimit(`register:${meta.ip ?? "?"}`, 10, 3600_000);
  const d = parse(registerSchema, input);
  return q.elevated(async () => {
    const exists = await q.one(`select 1 from users where phone = $1`, [d.phone]);
    if (exists) throw conflict("رقم الهاتف مسجل مسبقاً. يمكنك تسجيل الدخول.");
    const u = (await q.one<{ id: string }>(
      `insert into users(phone, account_type) values ($1,$2) returning id`, [d.phone, d.accountType],
    ))!;
    await q.exec(`insert into user_credentials(user_id, password_hash) values ($1,$2)`, [u.id, await hashPassword(d.password)]);
    await q.exec(`insert into user_profiles(user_id, display_name, city_id) values ($1,$2,$3)`, [u.id, d.displayName, d.cityId ?? null]);
    return { userId: u.id, phone: d.phone };
  });
}

export async function loginUser(q: Q, input: unknown, meta: { ip?: string | null } = {}) {
  const d = parse(z.object({ phone: phoneSchema, password: z.string().min(1, "أدخل كلمة المرور").max(128) }), input);
  enforceRateLimit(`login:${d.phone}`, 8, 15 * 60_000, "محاولات دخول كثيرة. حاول بعد 15 دقيقة.");
  enforceRateLimit(`login-ip:${meta.ip ?? "?"}`, 30, 15 * 60_000, "محاولات دخول كثيرة. حاول لاحقاً.");
  const row = await q.elevated(() =>
    q.one<{ id: string; status: string; password_hash: string }>(
      `select u.id, u.status, c.password_hash from users u join user_credentials c on c.user_id = u.id
        where u.phone = $1 and u.deleted_at is null`, [d.phone]),
  );
  if (!row) { await dummyVerify(d.password); throw new AppError("UNAUTHORIZED", "رقم الهاتف أو كلمة المرور غير صحيحة"); }
  if (!(await verifyPassword(d.password, row.password_hash))) throw new AppError("UNAUTHORIZED", "رقم الهاتف أو كلمة المرور غير صحيحة");
  if (row.status !== "active") throw new AppError("FORBIDDEN", "هذا الحساب موقوف. يرجى التواصل مع الدعم.");
  return { userId: row.id };
}

/** Issue an OTP. Returns devCode only when the console provider is active (never in production). */
export async function requestOtp(q: Q, phone: string, purpose: "verify_phone" | "reset_password") {
  enforceRateLimit(`otp:${phone}`, 1, 60_000, "يرجى الانتظار دقيقة قبل طلب رمز جديد");
  enforceRateLimit(`otp-hour:${phone}`, 5, 3600_000, "تجاوزت عدد الرموز المسموح بها. حاول بعد ساعة.");
  const code = otpCode();
  await q.elevated(async () => {
    if (purpose === "reset_password") {
      const u = await q.one(`select 1 from users where phone = $1 and deleted_at is null`, [phone]);
      if (!u) return; // do not reveal whether the number exists
    }
    await q.exec(`update otp_codes set consumed_at = now() where phone = $1 and purpose = $2 and consumed_at is null`, [phone, purpose]);
    await q.exec(`insert into otp_codes(phone, purpose, code_hash, expires_at) values ($1,$2,$3, now() + interval '10 minutes')`,
      [phone, purpose, hmac(`${phone}:${purpose}:${code}`)]);
  });
  const r = await sendOtpSms(phone, code);
  return { devCode: r.devCode };
}

export async function verifyOtp(q: Q, phone: string, purpose: "verify_phone" | "reset_password", code: string) {
  if (!/^\d{6}$/.test(code)) throw invalid("الرمز يتكون من 6 أرقام");
  return q.elevated(async () => {
    const row = await q.one<{ id: string; code_hash: string; attempts: number }>(
      `select id, code_hash, attempts from otp_codes where phone = $1 and purpose = $2 and consumed_at is null
         and expires_at > now() order by created_at desc limit 1`, [phone, purpose]);
    if (!row) throw invalid("انتهت صلاحية الرمز أو لم يُطلب. اطلب رمزاً جديداً.");
    if (row.attempts >= 5) throw invalid("تجاوزت عدد المحاولات. اطلب رمزاً جديداً.");
    if (!safeEqual(row.code_hash, hmac(`${phone}:${purpose}:${code}`))) {
      await q.exec(`update otp_codes set attempts = attempts + 1 where id = $1`, [row.id]);
      throw invalid("الرمز غير صحيح");
    }
    await q.exec(`update otp_codes set consumed_at = now() where id = $1`, [row.id]);
    return true;
  });
}

export async function confirmPhone(q: Q, actor: Actor, code: string) {
  await verifyOtp(q, actor.phone, "verify_phone", code);
  await q.elevated(() => q.exec(`update users set phone_verified_at = now() where id = $1`, [actor.id]));
}

export async function resetPassword(q: Q, input: unknown) {
  const d = parse(z.object({ phone: phoneSchema, code: z.string().trim(), password: passwordSchema }), input);
  await verifyOtp(q, d.phone, "reset_password", d.code);
  await q.elevated(async () => {
    const u = await q.one<{ id: string }>(`select id from users where phone = $1`, [d.phone]);
    if (!u) throw invalid("تعذر إعادة التعيين");
    await q.exec(`update user_credentials set password_hash = $2, updated_at = now() where user_id = $1`, [u.id, await hashPassword(d.password)]);
    await q.exec(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [u.id]);
    // possession of the phone proves ownership
    await q.exec(`update users set phone_verified_at = coalesce(phone_verified_at, now()) where id = $1`, [u.id]);
  });
}

export async function changePassword(q: Q, actor: Actor, input: unknown) {
  const d = parse(z.object({ current: z.string().min(1, "أدخل كلمة المرور الحالية"), password: passwordSchema }), input);
  await q.elevated(async () => {
    const c = await q.one<{ password_hash: string }>(`select password_hash from user_credentials where user_id = $1`, [actor.id]);
    if (!c || !(await verifyPassword(d.current, c.password_hash))) throw invalid("كلمة المرور الحالية غير صحيحة", { current: "كلمة المرور الحالية غير صحيحة" });
    await q.exec(`update user_credentials set password_hash = $2, updated_at = now() where user_id = $1`, [actor.id, await hashPassword(d.password)]);
  });
}

export const profileSchema = z.object({
  displayName: text(60, 2, "الاسم يجب أن يكون حرفين على الأقل"),
  bio: text(500).optional().default(""),
  cityId: optionalInt,
  districtId: optionalInt,
  showPhone: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
});

export async function updateProfile(q: Q, actor: Actor, input: unknown, avatarUrl?: string) {
  const d = parse(profileSchema, input);
  await q.exec(
    `update user_profiles set display_name = $2, bio = nullif($3,''), city_id = $4, district_id = $5, show_phone = $6,
       avatar_url = coalesce($7, avatar_url) where user_id = $1`,
    [actor.id, d.displayName, d.bio, d.cityId ?? null, d.districtId ?? null, d.showPhone, avatarUrl ?? null],
  );
}
