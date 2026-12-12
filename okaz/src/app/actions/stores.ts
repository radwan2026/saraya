"use server";
import { act, fd, str } from "@/server/web";
import { createStore, updateStore, requestVerification, addMember, removeMember } from "@/server/services/stores";
import { requestStorePlan } from "@/server/services/monetization";
import { storeImage } from "@/server/integrations/images";
import type { ActionState } from "@/components/ui/client";

export async function createStoreAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => createStore(q, a, fd(form)), { success: "تم إنشاء متجرك في عكاظ 🎉", redirectTo: "/dashboard/store" });
}
export async function updateStoreAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(async (q, a) => {
    const img = async (k: string) => { const f = form.get(k); return f instanceof File && f.size > 0 ? (await storeImage(f, "stores")).url : undefined; };
    await updateStore(q, a, str(form, "businessId"), fd(form), { logo: await img("logo"), cover: await img("cover") });
  }, { success: "تم حفظ بيانات المتجر", revalidate: ["/dashboard/store"] });
}
export async function requestVerificationAction(form: FormData) {
  await act((q, a) => requestVerification(q, a, str(form, "businessId")), { success: "تم إرسال طلب التوثيق للمراجعة", revalidate: ["/dashboard/store"] });
}
export async function addMemberAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => addMember(q, a, str(form, "businessId"), fd(form)), { success: "تمت إضافة العضو للفريق", revalidate: ["/dashboard/store"] });
}
export async function removeMemberAction(form: FormData) {
  await act((q, a) => removeMember(q, a, str(form, "businessId"), str(form, "userId")), { success: "تمت إزالة العضو", revalidate: ["/dashboard/store"] });
}
export async function requestPlanAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => requestStorePlan(q, a, str(form, "businessId"), str(form, "plan")), {
    success: "تم تسجيل طلب الاشتراك. سيتم التفعيل بعد تأكيد الدفع.", redirectTo: "/dashboard/billing",
  });
}
