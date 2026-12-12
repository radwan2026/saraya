export const lyd = (v: number | string | null | undefined) =>
  `${new Intl.NumberFormat("ar-LY", { maximumFractionDigits: 2 }).format(Number(v ?? 0))} د.ل`;

export const num = (v: number | string) => new Intl.NumberFormat("ar-LY").format(Number(v));

export function timeAgo(d: Date | string | null | undefined): string {
  if (!d) return "";
  const s = Math.round((Date.now() - new Date(d).getTime()) / 1000);
  const fut = s < 0;
  const a = Math.abs(s);
  const fmt = (n: number, one: string, two: string, many: string, few = many) =>
    n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`;
  let out: string;
  if (a < 60) return fut ? "خلال لحظات" : "الآن";
  if (a < 3600) out = fmt(Math.floor(a / 60), "دقيقة", "دقيقتين", "دقيقة", "دقائق");
  else if (a < 86400) out = fmt(Math.floor(a / 3600), "ساعة", "ساعتين", "ساعة", "ساعات");
  else if (a < 30 * 86400) out = fmt(Math.floor(a / 86400), "يوم", "يومين", "يوماً", "أيام");
  else if (a < 365 * 86400) out = fmt(Math.floor(a / (30 * 86400)), "شهر", "شهرين", "شهراً", "أشهر");
  else out = fmt(Math.floor(a / (365 * 86400)), "سنة", "سنتين", "سنة", "سنوات");
  return fut ? `خلال ${out}` : `منذ ${out}`;
}

export const dateAr = (d: Date | string | null | undefined, withTime = false) =>
  d ? new Intl.DateTimeFormat("ar-LY", { dateStyle: "medium", ...(withTime ? { timeStyle: "short" } : {}), timeZone: "Africa/Tripoli" }).format(new Date(d)) : "";

export const KIND_LABEL: Record<string, string> = { product: "منتج", service: "خدمة", skill: "مهارة", equipment: "معدات", stock: "مخزون تجاري" };
export const CONDITION_LABEL: Record<string, string> = {
  new: "جديد", like_new: "مستعمل بحالة ممتازة", good: "جيد", needs_repair: "يحتاج صيانة", not_applicable: "لا ينطبق",
};
export const SELLER_LABEL: Record<string, string> = { individual: "فرد", merchant: "تاجر", business: "شركة" };
export const PRODUCT_STATUS: Record<string, [string, string]> = {
  draft: ["مسودة", "gray"], pending_review: ["قيد المراجعة", "gold"], active: ["منشور", "green"], reserved: ["محجوز لتبادل", "gold"],
  exchanged: ["تم تبادله", "blue"], hidden: ["مخفي", "red"], archived: ["مؤرشف", "gray"],
};
export const OFFER_STATUS: Record<string, [string, string]> = {
  pending: ["بانتظار الرد", "gold"], accepted: ["مقبول", "green"], rejected: ["مرفوض", "red"], countered: ["عرض مضاد", "blue"],
  withdrawn: ["مسحوب", "gray"], expired: ["منتهي", "gray"],
};
export const TX_STATUS: Record<string, [string, string]> = {
  draft: ["مسودة", "gray"], pending: ["قيد الانتظار", "gold"], negotiation: ["تفاوض", "gold"], accepted: ["متفق عليه — حدد الموعد", "gold"],
  scheduled: ["موعد التسليم محدد", "blue"], inspection: ["قيد الفحص والتأكيد", "blue"], completed: ["مكتملة", "green"],
  cancelled: ["ملغاة", "gray"], disputed: ["نزاع قيد المراجعة", "red"], expired: ["منتهية", "gray"],
};
export const GROUP_STATUS: Record<string, [string, string]> = {
  proposed: ["بانتظار موافقة الجميع", "gold"], accepted: ["معتمدة", "green"], rejected: ["مرفوضة", "red"], cancelled: ["ملغاة", "gray"],
  completed: ["مكتملة", "green"], expired: ["منتهية", "gray"],
};
export const TX_EVENT_LABEL: Record<string, string> = {
  created: "تم إنشاء العملية بعد قبول العرض", schedule_proposed: "اقتراح موعد ومكان التسليم", schedule_agreed: "الموافقة على موعد التسليم",
  delivery_confirmed: "تأكيد التسليم والاستلام", cancelled: "إلغاء العملية", disputed: "فتح نزاع", dispute_resolved: "قرار الإدارة في النزاع",
};
export const ACCOUNT_LABEL = SELLER_LABEL;
export const CASH_DIRECTION: Record<string, string> = { none: "بدون فرق", offerer_pays: "يدفعه مقدم العرض", receiver_pays: "يدفعه صاحب الإعلان" };
