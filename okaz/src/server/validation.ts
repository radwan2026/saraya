import { z } from "zod";
import { invalid } from "./errors";
import { normalizeLibyanPhone } from "./lib/phone";

export const phoneSchema = z.string().trim().transform((v, ctx) => {
  const p = normalizeLibyanPhone(v);
  if (!p) { ctx.addIssue({ code: "custom", message: "رقم الهاتف غير صالح (مثال: 0912345678)" }); return z.NEVER; }
  return p;
});
export const passwordSchema = z.string()
  .min(8, "كلمة المرور يجب أن تكون 8 أحرف على الأقل")
  .max(128, "كلمة المرور طويلة جداً")
  .refine((v) => /[A-Za-z؀-ۿ]/.test(v) && /\d/.test(v), "يجب أن تحتوي كلمة المرور على حروف وأرقام");
export const uuid = z.string().uuid("معرّف غير صالح");
export const optionalInt = z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().int().positive().optional());
export const money = z.preprocess((v) => (v === "" || v == null ? 0 : Number(String(v).replace(/,/g, ""))),
  z.number({ message: "قيمة غير صالحة" }).min(0, "القيمة لا يمكن أن تكون سالبة").max(10_000_000, "القيمة كبيرة جداً"));
export const bool = z.preprocess((v) => v === true || v === "true" || v === "on" || v === "1", z.boolean());
export const text = (max: number, min = 0, msg?: string) =>
  z.string().trim().min(min, msg ?? `يجب ألا يقل النص عن ${min} أحرف`).max(max, `يجب ألا يزيد النص عن ${max} حرفاً`);

/** Parse with zod and throw a VALIDATION AppError carrying per-field Arabic messages. */
export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const k = issue.path.join(".") || "_";
    if (!fields[k]) fields[k] = issue.message;
  }
  throw invalid(Object.values(fields)[0] ?? "بيانات غير صالحة", fields);
}
