import type { Q } from "../db";

export type PlatformSettings = {
  require_phone_verification: boolean;
  require_product_review: boolean;
  free_active_listing_limit: number;
  offer_expiry_days: number;
  circle_expiry_days: number;
  message_rate_per_minute: number;
  max_images_per_product: number;
  support_phone: string;
  support_email: string;
  maintenance_banner: string;
};

export const DEFAULT_SETTINGS: PlatformSettings = {
  require_phone_verification: true,
  require_product_review: false,
  free_active_listing_limit: 15,
  offer_expiry_days: 7,
  circle_expiry_days: 5,
  message_rate_per_minute: 20,
  max_images_per_product: 8,
  support_phone: "",
  support_email: "support@okaz.ly",
  maintenance_banner: "",
};

export const SETTING_LABELS: Record<keyof PlatformSettings, string> = {
  require_phone_verification: "اشتراط توثيق الهاتف قبل النشر وتقديم العروض",
  require_product_review: "مراجعة الإدارة للعروض قبل ظهورها في السوق",
  free_active_listing_limit: "الحد الأقصى للعروض النشطة للحساب المجاني",
  offer_expiry_days: "مدة صلاحية عرض التبادل (أيام)",
  circle_expiry_days: "مدة صلاحية اقتراح دائرة عكاظ (أيام)",
  message_rate_per_minute: "الحد الأقصى للرسائل في الدقيقة لكل مستخدم",
  max_images_per_product: "الحد الأقصى لصور العرض",
  support_phone: "هاتف الدعم",
  support_email: "بريد الدعم",
  maintenance_banner: "رسالة تنبيه عامة أعلى الموقع (اتركها فارغة للإخفاء)",
};

export async function getSettings(q: Q): Promise<PlatformSettings> {
  const rows = await q.many<{ key: string; value: unknown }>(`select key, value from platform_settings`);
  const s = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  for (const r of rows) if (r.key in s) s[r.key] = r.value;
  return s as PlatformSettings;
}

export function coerceSetting(key: keyof PlatformSettings, raw: string): unknown {
  const def = DEFAULT_SETTINGS[key];
  if (typeof def === "boolean") return raw === "true" || raw === "on";
  if (typeof def === "number") {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) throw new Error("قيمة رقمية غير صالحة");
    return Math.floor(n);
  }
  return String(raw).slice(0, 500);
}
