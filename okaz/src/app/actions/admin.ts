"use server";
import { act, fd, str } from "@/server/web";
import { requirePermission, type Actor } from "@/server/auth/actor";
import type { Q } from "@/server/db";
import * as admin from "@/server/services/admin";
import { moderateProduct } from "@/server/services/products";
import { reviewVerification } from "@/server/services/stores";
import { handleReport } from "@/server/services/reports";
import { resolveDispute } from "@/server/services/transactions";
import { confirmPayment, rejectPayment, updatePlan } from "@/server/services/monetization";
import { storeImage } from "@/server/integrations/images";
import type { ActionState } from "@/components/ui/client";

/** Every admin action re-checks the permission server-side (never trust the UI). */
const guard = (perm: string, fn: (q: Q, a: Actor) => Promise<unknown>) => (q: Q, a: Actor) => fn(q, requirePermission(a, perm));

export async function userStatusAction(form: FormData) {
  await act(guard("users.manage", (q, a) => admin.setUserStatus(q, a, str(form, "userId"), str(form, "status") as "active", str(form, "reason"))),
    { success: "تم تحديث حالة الحساب", revalidate: ["/admin/users"] });
}
export async function verifyPhoneManualAction(form: FormData) {
  await act(guard("users.manage", (q, a) => admin.verifyUserPhoneManually(q, a, str(form, "userId"))), { success: "تم توثيق الهاتف يدوياً", revalidate: ["/admin/users"] });
}
export async function moderateProductAction(form: FormData) {
  await act(guard("products.moderate", (q, a) => moderateProduct(q, a, str(form, "productId"), str(form, "action") as "hide", str(form, "note") || undefined)),
    { success: "تم تنفيذ إجراء المراجعة", revalidate: ["/admin/products"] });
}
export async function verifyBusinessAction(form: FormData) {
  await act(guard("businesses.verify", (q, a) => reviewVerification(q, a, str(form, "businessId"), str(form, "approve") === "1", str(form, "note"))),
    { success: "تم حفظ قرار التوثيق", revalidate: ["/admin/businesses"] });
}
export async function handleReportAction(form: FormData) {
  await act(guard("reports.manage", (q, a) => handleReport(q, a, str(form, "reportId"), str(form, "status") as "resolved", str(form, "note"))),
    { success: "تم تحديث البلاغ", revalidate: ["/admin/reports"] });
}
export async function resolveDisputeAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("transactions.manage", (q, a) => resolveDispute(q, a, str(form, "transactionId"), str(form, "outcome") as "completed", str(form, "note"))),
    { success: "تم البت في النزاع", revalidate: [`/admin/transactions/${str(form, "transactionId")}`] });
}
export async function confirmPaymentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("payments.manage", (q, a) => confirmPayment(q, a, str(form, "paymentId"), fd(form))), { success: "تم تأكيد الدفع وتفعيل الخدمة", revalidate: ["/admin/payments"] });
}
export async function rejectPaymentAction(form: FormData) {
  await act(guard("payments.manage", (q, a) => rejectPayment(q, a, str(form, "paymentId"), str(form, "note"))), { success: "تم رفض الدفع", revalidate: ["/admin/payments"] });
}
export async function updatePlanAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("subscriptions.manage", (q, a) => updatePlan(q, a, Number(form.get("id")), fd(form))), { success: "تم حفظ الباقة", revalidate: ["/admin/plans"] });
}
export async function categoryAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = Number(form.get("id")) || null;
  return act(guard("categories.manage", (q, a) => admin.upsertCategory(q, a, id, fd(form))), { success: "تم حفظ التصنيف", revalidate: ["/admin/categories"] });
}
export async function toggleCategoryAction(form: FormData) {
  await act(guard("categories.manage", (q, a) => admin.toggleCategory(q, a, Number(form.get("id")))), { revalidate: ["/admin/categories"] });
}
export async function addSubcategoryAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("categories.manage", (q, a) => admin.addSubcategory(q, a, Number(form.get("categoryId")), str(form, "name"), str(form, "slug"))), { success: "تمت إضافة التصنيف الفرعي", revalidate: ["/admin/categories"] });
}
export async function toggleSubcategoryAction(form: FormData) {
  await act(guard("categories.manage", (q, a) => admin.toggleSubcategory(q, a, Number(form.get("id")))), { revalidate: ["/admin/categories"] });
}
export async function addCityAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("cities.manage", (q, a) => admin.addCity(q, a, str(form, "name_ar"), str(form, "name_en"), str(form, "slug"))), { success: "تمت إضافة المدينة", revalidate: ["/admin/cities"] });
}
export async function toggleCityAction(form: FormData) {
  await act(guard("cities.manage", (q, a) => admin.toggleCity(q, a, Number(form.get("id")))), { revalidate: ["/admin/cities"] });
}
export async function addDistrictAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("cities.manage", (q, a) => admin.addDistrict(q, a, Number(form.get("cityId")), str(form, "name"))), { success: "تمت إضافة المنطقة", revalidate: ["/admin/cities"] });
}
export async function settingsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("settings.manage", (q, a) => admin.updateSettings(q, a, Object.fromEntries([...form.entries()].map(([k, v]) => [k, String(v)])))),
    { success: "تم حفظ إعدادات المنصة", revalidate: ["/admin/settings"] });
}
export async function grantRoleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("admins.manage", async (q, a) => {
    const { normalizeLibyanPhone } = await import("@/server/lib/phone");
    const phone = normalizeLibyanPhone(str(form, "phone"));
    if (!phone) throw new (await import("@/server/errors")).AppError("VALIDATION", "رقم الهاتف غير صالح");
    await admin.grantRole(q, a, phone, str(form, "role"));
  }), { success: "تم منح الصلاحية", revalidate: ["/admin/staff"] });
}
export async function revokeRoleAction(form: FormData) {
  await act(guard("admins.manage", (q, a) => admin.revokeRole(q, a, str(form, "userId"), str(form, "role"))), { success: "تم سحب الصلاحية", revalidate: ["/admin/staff"] });
}
export async function rolePermissionsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("admins.manage", (q, a) => admin.setRolePermissions(q, a, Number(form.get("roleId")), form.getAll("perm").map(String))), { success: "تم تحديث صلاحيات الدور", revalidate: ["/admin/staff"] });
}
export async function createBannerAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act(guard("ads.manage", async (q, a) => {
    const f = form.get("image");
    const url = f instanceof File && f.size > 0 ? (await storeImage(f, "stores")).url : null;
    await admin.createBanner(q, a, fd(form), url);
  }), { success: "تم نشر الإعلان", revalidate: ["/admin/ads"] });
}
export async function adStatusAction(form: FormData) {
  await act(guard("ads.manage", (q, a) => admin.setAdStatus(q, a, str(form, "id"), str(form, "status") as "cancelled")), { success: "تم تحديث الإعلان", revalidate: ["/admin/ads"] });
}
