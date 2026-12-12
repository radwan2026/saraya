"use server";
import { act, str } from "@/server/web";
import { createOffer, respondToOffer, counterOffer } from "@/server/services/offers";
import { proposeSchedule, agreeSchedule, confirmDelivery, cancelTransaction, disputeTransaction } from "@/server/services/transactions";
import { createReview } from "@/server/services/reviews";
import { refreshProposals, dismissProposal, createCircleFromProposal, respondToCircle, cancelCircle } from "@/server/services/circles";
import type { ActionState } from "@/components/ui/client";

function offerInput(form: FormData) {
  return {
    offeredProductIds: form.getAll("offered").map(String),
    requestedProductIds: form.getAll("requested").map(String),
    cashDifference: form.get("cashDifference"),
    cashDirection: form.get("cashDirection") || "none",
    message: form.get("message") ?? "",
    terms: form.get("terms") ?? "",
  };
}

export async function createOfferAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => createOffer(q, a, offerInput(form)), { success: "تم إرسال عرض التبادل ✅", redirectTo: (id) => `/offers/${id}` });
}

export async function respondOfferAction(form: FormData) {
  const id = str(form, "offerId");
  const action = str(form, "action") as "accept" | "reject" | "withdraw";
  const msg = { accept: "تم قبول العرض وإنشاء عملية تبادل رسمية", reject: "تم رفض العرض", withdraw: "تم سحب العرض" }[action];
  await act((q, a) => respondToOffer(q, a, id, action, str(form, "reason")), {
    success: msg,
    redirectTo: (r) => ((r as { transactionId?: string }).transactionId ? `/transactions/${(r as { transactionId: string }).transactionId}` : `/offers/${id}`),
  });
}

export async function counterOfferAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => counterOffer(q, a, str(form, "offerId"), offerInput(form)), { success: "تم إرسال العرض المضاد", redirectTo: (id) => `/offers/${id}` });
}

const txPath = (form: FormData) => `/transactions/${str(form, "transactionId")}`;

export async function proposeScheduleAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => proposeSchedule(q, a, str(form, "transactionId"), {
    meetingAt: str(form, "meetingAt"), meetingPlace: str(form, "meetingPlace"), meetingCityId: form.get("meetingCityId"),
  }), { success: "تم إرسال الموعد المقترح للأطراف", revalidate: [txPath(form)] });
}
export async function agreeScheduleAction(form: FormData) {
  await act((q, a) => agreeSchedule(q, a, str(form, "transactionId")), { success: "تمت الموافقة على الموعد", revalidate: [txPath(form)] });
}
export async function confirmDeliveryAction(form: FormData) {
  await act((q, a) => confirmDelivery(q, a, str(form, "transactionId")), { success: "تم تسجيل تأكيدك للتسليم والاستلام", revalidate: [txPath(form)] });
}
export async function cancelTxAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => cancelTransaction(q, a, str(form, "transactionId"), str(form, "reason")), { success: "تم إلغاء العملية", revalidate: [txPath(form)] });
}
export async function disputeTxAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => disputeTransaction(q, a, str(form, "transactionId"), str(form, "reason")), { success: "تم فتح النزاع، سيتواصل معك فريق عكاظ", revalidate: [txPath(form)] });
}
export async function reviewAction(_: ActionState, form: FormData): Promise<ActionState> {
  return act((q, a) => createReview(q, a, str(form, "transactionId"), Object.fromEntries(form)), { success: "شكراً! تم نشر تقييمك", revalidate: [txPath(form)] });
}

export async function refreshCirclesAction() {
  await act((q, a) => refreshProposals(q, a), { success: "تم تحديث اقتراحات دائرة عكاظ", revalidate: ["/circles"] });
}
export async function dismissProposalAction(form: FormData) {
  await act((q, a) => dismissProposal(q, a, str(form, "id")), { revalidate: ["/circles"] });
}
export async function startCircleAction(form: FormData) {
  await act((q, a) => createCircleFromProposal(q, a, str(form, "id")), { success: "تم إرسال اقتراح الدائرة لجميع الأطراف", redirectTo: (id) => `/circles/${id}` });
}
export async function respondCircleAction(form: FormData) {
  const id = str(form, "groupId");
  const accept = str(form, "accept") === "1";
  await act((q, a) => respondToCircle(q, a, id, accept), {
    success: accept ? "تم تسجيل موافقتك" : "تم تسجيل رفضك وإلغاء الدائرة",
    redirectTo: (r) => ((r as { transactionId?: string }).transactionId ? `/transactions/${(r as { transactionId: string }).transactionId}` : `/circles/${id}`),
  });
}
export async function cancelCircleAction(form: FormData) {
  await act((q, a) => cancelCircle(q, a, str(form, "groupId")), { success: "تم إلغاء الدائرة", revalidate: [`/circles/${str(form, "groupId")}`] });
}
