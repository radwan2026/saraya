export const money = (v: number | string | null | undefined) =>
  v == null ? "" : `${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 })} د.ل`;

export const date = (v: string) => new Date(v).toLocaleDateString("ar-LY-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });

export const dateTime = (v: string) =>
  new Date(v).toLocaleString("ar-LY-u-nu-latn", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

export function ago(v: string) {
  const min = Math.round((Date.now() - new Date(v).getTime()) / 60000);
  const rtf = new Intl.RelativeTimeFormat("ar-u-nu-latn", { numeric: "auto" });
  if (min < 1) return "الآن";
  if (min < 60) return rtf.format(-min, "minute");
  if (min < 1440) return rtf.format(-Math.round(min / 60), "hour");
  return rtf.format(-Math.round(min / 1440), "day");
}

export const CONDITIONS: Record<string, string> = { original: "أصلي بحسب المورد", alternative: "بديل", used: "مستعمل" };
export const FIT: Record<string, [string, string]> = {
  confirmed: ["توافق موثق", "ok"],
  verify: ["يحتاج تأكيد التوافق", "warn"],
  mismatch: ["لا تناسب سيارتك", "bad"],
};
export const ORDER: Record<string, [string, string]> = {
  pending: ["ينتظر تأكيد التاجر", "warn"],
  confirmed: ["أكد التاجر التوفر", "info"],
  ready: ["جاهز للاستلام", "info"],
  completed: ["مكتمل", "ok"],
  rejected: ["اعتذر التاجر", "bad"],
  cancelled: ["ملغي", ""],
  return_requested: ["طلب إرجاع", "warn"],
  returned: ["أُرجع", ""],
};
export const BOOKING: Record<string, [string, string]> = {
  requested: ["ينتظر تأكيد الورشة", "warn"],
  confirmed: ["موعد مؤكد", "info"],
  inspecting: ["قيد الفحص", "info"],
  completed: ["مكتمل", "ok"],
  rejected: ["اعتذرت الورشة", "bad"],
  cancelled: ["ملغي", ""],
};
export const URGENCY: Record<string, string> = {
  stop: "أوقف السيارة واطلب مختصاً",
  check_now: "افحصها في أقرب وقت",
  soon: "افحصها قريباً",
  normal: "لا يظهر استعجال",
};
export const tel = (p: string) => `tel:+218${p.replace(/^0/, "")}`;
export const whatsapp = (p: string, text = "") => `https://wa.me/218${p.replace(/^0/, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const mapUrl = (b: { lat?: number | null; lng?: number | null; name: string; area?: string | null; city: string }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(b.lat && b.lng ? `${b.lat},${b.lng}` : [b.name, b.area, b.city].filter(Boolean).join(" "))}`;
