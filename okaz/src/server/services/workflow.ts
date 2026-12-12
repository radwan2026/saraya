/**
 * Pure state machines for offers and exchange transactions — no I/O, unit-tested.
 */
export type OfferStatus = "pending" | "accepted" | "rejected" | "countered" | "withdrawn" | "expired";
export type OfferAction = "accept" | "reject" | "counter" | "withdraw";

/** Who may do what on a pending offer. */
export function offerActionAllowed(status: OfferStatus, action: OfferAction, role: "sender" | "recipient", expired: boolean): string | null {
  if (status !== "pending") return "لم يعد هذا العرض قابلاً للتعديل";
  if (expired) return "انتهت صلاحية هذا العرض";
  if (action === "withdraw") return role === "sender" ? null : "فقط مقدم العرض يمكنه سحبه";
  return role === "recipient" ? null : "فقط مستلم العرض يمكنه الرد عليه";
}

export type TxStatus =
  | "draft" | "pending" | "negotiation" | "accepted" | "scheduled" | "inspection" | "completed" | "cancelled" | "disputed" | "expired";

export const TX_TRANSITIONS: Record<TxStatus, TxStatus[]> = {
  draft: ["pending", "cancelled"],
  pending: ["negotiation", "accepted", "cancelled", "expired"],
  negotiation: ["accepted", "cancelled", "expired"],
  accepted: ["scheduled", "cancelled", "disputed", "expired"],
  scheduled: ["scheduled", "inspection", "completed", "cancelled", "disputed"],
  inspection: ["completed", "cancelled", "disputed"],
  completed: [],
  cancelled: [],
  disputed: ["completed", "cancelled"], // admin resolution only
  expired: [],
};

export function canTransition(from: TxStatus, to: TxStatus) {
  return TX_TRANSITIONS[from].includes(to);
}

export const TX_OPEN: TxStatus[] = ["accepted", "scheduled", "inspection", "disputed"];

/** Status after a party confirms receipt/delivery. Completed only when every party confirmed. */
export function afterDeliveryConfirmation(current: TxStatus, confirmed: number, totalParties: number): TxStatus {
  if (!["scheduled", "inspection"].includes(current)) throw new Error("لا يمكن تأكيد التسليم قبل تحديد موعد التسليم");
  return confirmed >= totalParties ? "completed" : current === "scheduled" ? "inspection" : current;
}

/** Status after a party agrees on the proposed meeting. Scheduled only when every party agreed. */
export function afterScheduleAgreement(current: TxStatus, agreed: number, totalParties: number): TxStatus {
  if (!["accepted", "scheduled"].includes(current)) throw new Error("لا يمكن تعديل الموعد في هذه المرحلة");
  return agreed >= totalParties ? "scheduled" : "accepted";
}

/** Cash difference rule: who pays whom (purely informational — the platform holds no money). */
export function cashPayer(direction: "none" | "offerer_pays" | "receiver_pays", offererId: string, receiverId: string) {
  return direction === "offerer_pays" ? offererId : direction === "receiver_pays" ? receiverId : null;
}
