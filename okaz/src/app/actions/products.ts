"use server";
import { act, fd, str, flash } from "@/server/web";
import { createDraft, saveStep, publish, addImage, removeImage, makeCover, setStatus, deleteProduct, toggleSaved, saveSearch, deleteSavedSearch,
  toggleSavedSearchNotify, parseFilters } from "@/server/services/products";
import { storeImage } from "@/server/integrations/images";
import { createReport } from "@/server/services/reports";
import { requestFeatured } from "@/server/services/monetization";
import type { ActionState } from "@/components/ui/client";

export async function createDraftAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => createDraft(q, a, fd(form)), { redirectTo: (id) => `/products/${id}/edit?step=2` });
}

export async function saveStepAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = str(form, "productId");
  const step = Number(form.get("step")) as 1 | 2 | 3 | 4;
  const data = { ...fd(form), wantedCategoryIds: form.getAll("wantedCategoryIds") };
  const intent = str(form, "intent");
  return act((q, a) => saveStep(q, a, id, step, data), {
    success: intent === "draft" ? "تم حفظ المسودة. يمكنك العودة إليها من «عروضي»." : undefined,
    redirectTo: intent === "draft" ? "/dashboard/listings" : `/products/${id}/edit?step=${step + 1}`,
  });
}

export async function uploadImagesAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = str(form, "productId");
  const files = form.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "اختر صورة واحدة على الأقل" };
  return act(async (q, a) => {
    for (const f of files.slice(0, 8)) await addImage(q, a, id, await storeImage(f, "products"));
  }, { success: "تم رفع الصور", revalidate: [`/products/${id}/edit`] });
}

export async function removeImageAction(form: FormData) {
  await act((q, a) => removeImage(q, a, str(form, "imageId")), { revalidate: [`/products/${str(form, "productId")}/edit`] });
}
export async function coverImageAction(form: FormData) {
  await act((q, a) => makeCover(q, a, str(form, "imageId")), { revalidate: [`/products/${str(form, "productId")}/edit`] });
}

export async function publishAction(_: ActionState, form: FormData): Promise<ActionState> {
  const id = str(form, "productId");
  let status = "";
  const r = await act(async (q, a) => { status = await publish(q, a, id); });
  if (r?.error) return r;
  await flash(status === "active" ? "تم نشر عرضك في سوق عكاظ 🎉" : "تم إرسال عرضك للمراجعة، سيظهر بعد موافقة الإدارة");
  const { redirect } = await import("next/navigation");
  redirect(`/products/${id}`);
  return null;
}

export async function productStatusAction(form: FormData) {
  const id = str(form, "productId");
  const to = str(form, "to") as "archived" | "active";
  await act((q, a) => setStatus(q, a, id, to), { success: to === "archived" ? "تمت أرشفة العرض" : "تمت إعادة نشر العرض", revalidate: ["/dashboard/listings"] });
}

export async function deleteProductAction(form: FormData) {
  await act((q, a) => deleteProduct(q, a, str(form, "productId")), { success: "تم حذف العرض", redirectTo: "/dashboard/listings" });
}

export async function toggleSaveAction(form: FormData) {
  const id = str(form, "productId");
  let saved = false;
  await act(async (q, a) => { saved = await toggleSaved(q, a, id); }, { revalidate: [`/products/${id}`, "/dashboard/saved", "/", "/explore"] });
  await flash(saved ? "تم حفظ العرض في المفضلة" : "تمت إزالة العرض من المفضلة");
}

export async function saveSearchAction(_: ActionState, form: FormData): Promise<ActionState> {
  const params = Object.fromEntries(new URLSearchParams(str(form, "query")));
  return act((q, a) => saveSearch(q, a, str(form, "name"), parseFilters(params)), { success: "تم حفظ البحث. سننبهك عند ظهور عرض مطابق." });
}
export async function deleteSavedSearchAction(form: FormData) {
  await act((q, a) => deleteSavedSearch(q, a, str(form, "id")), { success: "تم حذف البحث المحفوظ", revalidate: ["/dashboard/searches"] });
}
export async function toggleSearchNotifyAction(form: FormData) {
  await act((q, a) => toggleSavedSearchNotify(q, a, str(form, "id")), { revalidate: ["/dashboard/searches"] });
}

export async function reportAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => createReport(q, a, fd(form)), { success: "شكراً لك، تم إرسال البلاغ وسيراجعه فريق عكاظ." });
}

export async function requestFeaturedAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => requestFeatured(q, a, str(form, "productId"), str(form, "plan")), {
    success: "تم تسجيل طلب التمييز. سيتم التفعيل بعد تأكيد الدفع من الإدارة.", redirectTo: "/dashboard/billing",
  });
}
