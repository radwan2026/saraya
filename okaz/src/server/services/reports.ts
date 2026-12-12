import { z } from "zod";
import type { Q } from "../db";
import { requirePermission, type Actor } from "../auth/actor";
import { conflict, notFound } from "../errors";
import { enforceRateLimit } from "../ratelimit";
import { parse, text } from "../validation";
import { notifyStaff } from "./notifications";
import { audit } from "./audit";

export const REPORT_REASONS = {
  fake: "منتج وهمي أو غير حقيقي", fraud: "احتيال أو محاولة نصب", prohibited: "سلعة أو خدمة محظورة",
  abuse: "إساءة أو سلوك غير لائق", suspicious: "حساب مشبوه", spam: "رسائل مزعجة / سبام", other: "سبب آخر",
} as const;

export const reportSchema = z.object({
  targetType: z.enum(["product", "user", "message", "conversation", "business", "review"]),
  targetId: z.string().uuid(),
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS], { message: "اختر سبب البلاغ" }),
  details: text(2000).optional().default(""),
});

const TARGET_TABLE: Record<string, string> = {
  product: "products", user: "users", message: "messages", conversation: "conversations", business: "business_profiles", review: "reviews",
};

export async function createReport(q: Q, actor: Actor, input: unknown) {
  enforceRateLimit(`report:${actor.id}`, 10, 3600_000, "أرسلت بلاغات كثيرة. حاول لاحقاً.");
  const d = parse(reportSchema, input);
  // the target must exist and (for messages/conversations) be visible to the reporter under RLS
  const exists = await q.one(`select 1 from ${TARGET_TABLE[d.targetType]} where id = $1`, [d.targetId]);
  if (!exists) throw notFound("العنصر المُبلّغ عنه غير موجود");
  const dup = await q.one(`select 1 from reports where reporter_id = $1 and target_type = $2 and target_id = $3 and status in ('open','reviewing')`,
    [actor.id, d.targetType, d.targetId]);
  if (dup) throw conflict("لديك بلاغ مفتوح على هذا العنصر بالفعل، سيراجعه فريقنا قريباً");
  await q.exec(`insert into reports(reporter_id, target_type, target_id, reason, details) values ($1,$2,$3,$4,nullif($5,''))`,
    [actor.id, d.targetType, d.targetId, d.reason, d.details]);
  await notifyStaff(q, "reports.manage", { type: "admin_report", title: `بلاغ جديد: ${REPORT_REASONS[d.reason]}`, link: `/admin/reports` });
}

export async function handleReport(q: Q, actor: Actor, id: string, status: "reviewing" | "resolved" | "dismissed", note: string) {
  requirePermission(actor, "reports.manage");
  const n = await q.exec(`update reports set status = $2, resolution_note = nullif($3,''), handled_by = $4, handled_at = now() where id = $1`, [id, status, note, actor.id]);
  if (!n) throw notFound();
  await audit(q, actor, `report.${status}`, "report", id, { note });
}
