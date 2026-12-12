import { z } from "zod";
import type { Q } from "../db";
import { requirePermission, type Actor } from "../auth/actor";
import { conflict, invalid, notFound } from "../errors";
import { parse, text } from "../validation";
import { notify, notifyStaff } from "./notifications";
import { audit } from "./audit";
import { assertCanEdit } from "./products";
import { assertStoreRole } from "./stores";

/**
 * Platform services (featured listings, store plans). No real payment gateway is wired:
 * requests create a PENDING payment that staff confirm manually after receiving funds
 * offline (bank transfer / cash). Each record is flagged is_electronically_processed=false.
 * Core barter remains free; the platform never holds balances.
 */
export type Plan = { id: number; code: string; name_ar: string; kind: string; price: string; currency: string; duration_days: number;
  max_active_listings: number | null; features: string[]; is_active: boolean; sort: number };

export async function listPlans(q: Q, kind?: string, includeInactive = false) {
  return q.many<Plan>(`select * from subscription_plans where ($1::text is null or kind = $1) and ($2 or is_active) order by sort, price`, [kind ?? null, includeInactive]);
}

export async function requestFeatured(q: Q, actor: Actor, productId: string, planCode: string) {
  const p = await assertCanEdit(q, actor, productId);
  if (p.status !== "active") throw conflict("يمكن تمييز العروض النشطة فقط");
  const plan = await q.one<Plan>(`select * from subscription_plans where code = $1 and kind = 'featured' and is_active`, [planCode]);
  if (!plan) throw notFound("الباقة غير متاحة");
  if (await q.one(`select 1 from advertisements where product_id = $1 and status = 'pending_payment'`, [productId])) throw conflict("يوجد طلب تمييز قيد الدفع لهذا العرض");
  const pay = (await q.one<{ id: string }>(`insert into payments(user_id, amount, currency, purpose, method, note) values ($1,$2,$3,'featured_ad','manual',$4) returning id`,
    [actor.id, plan.price, plan.currency, `تمييز عرض — ${plan.name_ar}`]))!;
  const ad = (await q.one<{ id: string }>(`insert into advertisements(placement, product_id, user_id, plan_id, status, payment_id) values ('featured',$1,$2,$3,'pending_payment',$4) returning id`,
    [productId, actor.id, plan.id, pay.id]))!;
  await q.elevated(() => q.exec(`update payments set reference_id = $2 where id = $1`, [pay.id, ad.id]));
  await notifyStaff(q, "payments.manage", { type: "admin_payment", title: `طلب تمييز عرض (${plan.price} د.ل) بانتظار تأكيد الدفع`, link: `/admin/payments` });
  return pay.id;
}

export async function requestStorePlan(q: Q, actor: Actor, businessId: string, planCode: string) {
  await assertStoreRole(q, actor, businessId, ["owner"]);
  const plan = await q.one<Plan>(`select * from subscription_plans where code = $1 and kind in ('store','enterprise') and is_active`, [planCode]);
  if (!plan) throw notFound("الباقة غير متاحة");
  if (await q.one(`select 1 from subscriptions where business_id = $1 and status = 'pending_payment'`, [businessId])) throw conflict("يوجد طلب اشتراك قيد الدفع");
  const pay = (await q.one<{ id: string }>(`insert into payments(user_id, amount, currency, purpose, method, note) values ($1,$2,$3,'subscription','manual',$4) returning id`,
    [actor.id, plan.price, plan.currency, `اشتراك ${plan.name_ar}`]))!;
  const sub = (await q.one<{ id: string }>(`insert into subscriptions(user_id, business_id, plan_id, status, payment_id) values ($1,$2,$3,'pending_payment',$4) returning id`,
    [actor.id, businessId, plan.id, pay.id]))!;
  await q.elevated(() => q.exec(`update payments set reference_id = $2 where id = $1`, [pay.id, sub.id]));
  await notifyStaff(q, "payments.manage", { type: "admin_payment", title: `طلب اشتراك متجر (${plan.price} د.ل) بانتظار تأكيد الدفع`, link: `/admin/payments` });
  return pay.id;
}

export async function myPayments(q: Q, actor: Actor) {
  return q.many<{ id: string; amount: string; purpose: string; status: string; note: string | null; created_at: Date; is_electronically_processed: boolean }>(
    `select id, amount, purpose, status, note, created_at, is_electronically_processed from payments where user_id = $1 order by created_at desc`, [actor.id]);
}

export const confirmSchema = z.object({
  method: z.enum(["manual", "bank_transfer", "cash"]),
  providerRef: text(120).optional().default(""),
  note: text(300).optional().default(""),
});

/** Staff confirm an offline payment → activates the linked ad or subscription. */
export async function confirmPayment(q: Q, actor: Actor, paymentId: string, input: unknown) {
  requirePermission(actor, "payments.manage");
  const d = parse(confirmSchema, input);
  const pay = await q.one<{ id: string; status: string; purpose: string; reference_id: string | null; user_id: string }>(
    `select id, status, purpose, reference_id, user_id from payments where id = $1 for update`, [paymentId]);
  if (!pay) throw notFound();
  if (pay.status !== "pending") throw conflict("تمت معالجة هذا الدفع مسبقاً");
  await q.exec(`update payments set status = 'confirmed', method = $2, provider_ref = nullif($3,''), note = coalesce(nullif($4,''), note),
     confirmed_by = $5, confirmed_at = now(), is_electronically_processed = false where id = $1`, [paymentId, d.method, d.providerRef, d.note, actor.id]);
  if (pay.purpose === "featured_ad" && pay.reference_id) {
    const ad = (await q.one<{ product_id: string; duration_days: number }>(
      `update advertisements a set status = 'active', starts_at = now(), ends_at = now() + (sp.duration_days || ' days')::interval
         from subscription_plans sp where a.id = $1 and sp.id = a.plan_id returning a.product_id, sp.duration_days`, [pay.reference_id]))!;
    await q.exec(`update products set featured_until = greatest(coalesce(featured_until, now()), now()) + ($2 || ' days')::interval where id = $1`,
      [ad.product_id, String(ad.duration_days)]);
    await notify(q, pay.user_id, { type: "featured_active", title: "تم تفعيل تمييز عرضك ⭐", link: `/products/${ad.product_id}` });
  } else if (pay.purpose === "subscription" && pay.reference_id) {
    await q.exec(`update subscriptions s set status = 'active', starts_at = now(), ends_at = now() + (sp.duration_days || ' days')::interval
        from subscription_plans sp where s.id = $1 and sp.id = s.plan_id`, [pay.reference_id]);
    await notify(q, pay.user_id, { type: "subscription_active", title: "تم تفعيل اشتراك متجرك ✅", link: `/dashboard/store` });
  }
  await audit(q, actor, "payment.confirm", "payment", paymentId, d);
}

export async function rejectPayment(q: Q, actor: Actor, paymentId: string, note: string) {
  requirePermission(actor, "payments.manage");
  const pay = await q.one<{ status: string; purpose: string; reference_id: string | null; user_id: string }>(`select status, purpose, reference_id, user_id from payments where id = $1 for update`, [paymentId]);
  if (!pay) throw notFound();
  if (pay.status !== "pending") throw conflict("تمت معالجة هذا الدفع مسبقاً");
  await q.exec(`update payments set status = 'rejected', note = $2, confirmed_by = $3, confirmed_at = now() where id = $1`, [paymentId, note || "رُفض", actor.id]);
  if (pay.purpose === "featured_ad") await q.exec(`update advertisements set status = 'cancelled' where id = $1`, [pay.reference_id]);
  if (pay.purpose === "subscription") await q.exec(`update subscriptions set status = 'cancelled' where id = $1`, [pay.reference_id]);
  await audit(q, actor, "payment.reject", "payment", paymentId, { note });
  await notify(q, pay.user_id, { type: "payment_rejected", title: "لم يتم تأكيد طلب الدفع", body: note, link: `/dashboard/billing` });
}

export const planSchema = z.object({
  name_ar: text(80, 2), price: z.preprocess(Number, z.number().min(0).max(1_000_000)),
  duration_days: z.preprocess(Number, z.number().int().min(1).max(3650)),
  max_active_listings: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(0).nullable()),
  features: z.string().max(2000).default(""), is_active: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});

export async function updatePlan(q: Q, actor: Actor, id: number, input: unknown) {
  requirePermission(actor, "subscriptions.manage");
  const d = parse(planSchema, input);
  const features = d.features.split("\n").map((s) => s.trim()).filter(Boolean);
  const n = await q.exec(`update subscription_plans set name_ar=$2, price=$3, duration_days=$4, max_active_listings=$5, features=$6, is_active=$7, updated_at=now() where id=$1`,
    [id, d.name_ar, d.price, d.duration_days, d.max_active_listings, JSON.stringify(features), d.is_active]);
  if (!n) throw invalid("الباقة غير موجودة");
  await audit(q, actor, "plan.update", "plan", String(id), d);
}

export async function expireMonetization(q: Q) {
  await q.elevated(async () => {
    await q.exec(`update advertisements set status = 'expired' where status = 'active' and ends_at <= now()`);
    await q.exec(`update subscriptions set status = 'expired' where status = 'active' and ends_at <= now()`);
  });
}
