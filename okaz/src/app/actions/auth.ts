"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { tx, guest } from "@/server/db";
import { AppError } from "@/server/errors";
import { unstable_rethrow } from "next/navigation";
import { createSession, setSessionCookie, destroySession, getActor, requestMeta } from "@/server/auth/session";
import { registerUser, loginUser, requestOtp, confirmPhone, resetPassword, changePassword, updateProfile } from "@/server/services/auth";
import { ctxOf } from "@/server/auth/actor";
import { act, fd, flash, str } from "@/server/web";
import { phoneSchema, parse } from "@/server/validation";
import { storeImage } from "@/server/integrations/images";
import type { ActionState } from "@/components/ui/client";

const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/");

export async function registerAction(_: ActionState, form: FormData): Promise<ActionState> {
  const meta = await requestMeta();
  try {
    await guest(async (q) => {
      const { userId } = await registerUser(q, { ...fd(form), acceptTerms: form.get("acceptTerms") === "on" ? true : undefined }, meta);
      const s = await createSession(q, userId, meta);
      await setSessionCookie(s.token, s.maxAge);
    });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) return { error: e.message, fields: e.fields };
    throw e;
  }
  await flash("مرحباً بك في عكاظ! وثّق رقم هاتفك للبدء في التبادل.");
  redirect("/verify-phone?send=1");
}

export async function loginAction(_: ActionState, form: FormData): Promise<ActionState> {
  const meta = await requestMeta();
  try {
    await guest(async (q) => {
      const { userId } = await loginUser(q, fd(form), meta);
      const s = await createSession(q, userId, meta);
      await setSessionCookie(s.token, s.maxAge);
    });
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) return { error: e.message, fields: e.fields };
    throw e;
  }
  redirect(safeNext(str(form, "next")));
}

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

export async function sendVerifyOtpAction(_: ActionState): Promise<ActionState> {
  const actor = await getActor();
  if (!actor) return { error: "يرجى تسجيل الدخول" };
  if (actor.phoneVerified) return { message: "رقم هاتفك موثق بالفعل" };
  try {
    const r = await tx(ctxOf(actor), (q) => requestOtp(q, actor.phone, "verify_phone"));
    return { message: "أرسلنا رمز التحقق إلى هاتفك", devCode: r.devCode };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
}

export async function confirmPhoneAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => confirmPhone(q, a, str(form, "code").trim()), { success: "تم توثيق رقم هاتفك ✅", redirectTo: "/dashboard" });
}

export async function forgotPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    const phone = parse(phoneSchema, str(form, "phone"));
    const r = await guest((q) => requestOtp(q, phone, "reset_password"));
    return { ok: true, message: "إذا كان الرقم مسجلاً فستصلك رسالة برمز إعادة التعيين.", devCode: r.devCode };
  } catch (e) {
    if (e instanceof AppError) return { error: e.message, fields: e.fields };
    throw e;
  }
}

export async function resetPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  try {
    await guest((q) => resetPassword(q, fd(form)));
  } catch (e) {
    if (e instanceof AppError) return { error: e.message, fields: e.fields };
    throw e;
  }
  await flash("تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.");
  redirect("/login");
}

export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => changePassword(q, a, fd(form)), { success: "تم تغيير كلمة المرور" });
}

export async function updateProfileAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(async (q, a) => {
    const file = form.get("avatar");
    const avatar = file instanceof File && file.size > 0 ? (await storeImage(file, "avatars")).url : undefined;
    await updateProfile(q, a, fd(form), avatar);
  }, { success: "تم حفظ الملف الشخصي", revalidate: ["/dashboard/settings"] });
}

export async function setCityAction(form: FormData) {
  const city = str(form, "city");
  (await cookies()).set("okaz_city", city, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  redirect(safeNext(str(form, "back") || "/"));
}
