import { z } from "zod";
import type { Q } from "../db";
import { requirePermission, type Actor } from "../auth/actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { optionalInt, parse, phoneSchema, text } from "../validation";
import { notify, notifyStaff } from "./notifications";
import { audit } from "./audit";

export const storeSchema = z.object({
  kind: z.enum(["merchant", "company"]),
  name: text(80, 2, "اسم المتجر مطلوب"),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{3,60}$/, "الرابط: أحرف إنجليزية صغيرة وأرقام وشرطة (3 أحرف على الأقل)"),
  description: text(2000).optional().default(""),
  cityId: optionalInt,
  districtId: optionalInt,
  address: text(200).optional().default(""),
  publicPhone: text(30).optional().default(""),
  publicEmail: z.string().trim().max(120).email("بريد إلكتروني غير صالح").optional().or(z.literal("")),
  website: z.string().trim().max(200).url("رابط غير صالح").optional().or(z.literal("")),
  commercialRegisterNo: text(60).optional().default(""),
});

export type Store = {
  id: string; owner_id: string; kind: "merchant" | "company"; name: string; slug: string; description: string | null; logo_url: string | null; cover_url: string | null;
  city_id: number | null; district_id: number | null; city_name: string | null; address: string | null; public_phone: string | null; public_email: string | null;
  website: string | null; commercial_register_no: string | null; verification_status: string; verification_note: string | null; is_demo: boolean; created_at: Date;
  product_count: number; avg_rating: string; review_count: number; completed_count: number; categories: string[]; plan_name: string | null;
};

const STORE_SELECT = `
  select b.*, c.name_ar as city_name, t.avg_rating, t.review_count, t.completed_count,
    (select count(*) from products p where p.business_id = b.id and p.status = 'active' and p.deleted_at is null)::int as product_count,
    array(select distinct ca.name_ar from products p join categories ca on ca.id = p.category_id
           where p.business_id = b.id and p.status = 'active' and p.deleted_at is null limit 6) as categories,
    (select sp.name_ar from subscriptions s join subscription_plans sp on sp.id = s.plan_id
      where s.business_id = b.id and s.status = 'active' and s.ends_at > now() order by s.ends_at desc limit 1) as plan_name
  from business_profiles b join user_trust t on t.user_id = b.owner_id left join cities c on c.id = b.city_id`;

export async function listStores(q: Q, opts: { q?: string; city?: string; limit?: number } = {}) {
  const params: unknown[] = [];
  let where = `b.deleted_at is null`;
  if (opts.q) { params.push(opts.q); where += ` and okaz_norm(b.name || ' ' || coalesce(b.description,'')) like '%' || okaz_norm($${params.length}) || '%'`; }
  if (opts.city) { params.push(opts.city); where += ` and c.slug = $${params.length}`; }
  return q.many<Store>(`${STORE_SELECT} where ${where}
    order by (b.verification_status = 'verified') desc, (select count(*) from products p where p.business_id = b.id and p.status = 'active') desc
    limit ${opts.limit ?? 60}`, params);
}

export async function getStoreBySlug(q: Q, slug: string) {
  const s = await q.one<Store>(`${STORE_SELECT} where b.slug = $1 and b.deleted_at is null`, [slug]);
  if (!s) throw notFound("المتجر غير موجود");
  return s;
}

/** Stores the actor can manage (owner or manager). */
export async function myStores(q: Q, actor: Actor) {
  return q.many<Store & { my_role: string }>(`${STORE_SELECT.replace("select b.*", "select b.*, m.role as my_role")}
     join business_members m on m.business_id = b.id and m.user_id = $1 where b.deleted_at is null order by b.created_at`, [actor.id]);
}

export async function assertStoreRole(q: Q, actor: Actor, businessId: string, roles: string[] = ["owner", "manager"]) {
  const m = await q.one<{ role: string }>(`select role from business_members where business_id = $1 and user_id = $2`, [businessId, actor.id]);
  if (!m || !roles.includes(m.role)) throw forbidden("ليست لديك صلاحية إدارة هذا المتجر");
  return m.role;
}

export async function createStore(q: Q, actor: Actor, input: unknown) {
  const d = parse(storeSchema, input);
  if (await q.one(`select 1 from business_profiles where owner_id = $1 and deleted_at is null`, [actor.id])) throw conflict("لديك متجر بالفعل");
  if (await q.one(`select 1 from business_profiles where slug = $1`, [d.slug])) throw invalid("رابط المتجر مستخدم", { slug: "هذا الرابط مستخدم، اختر رابطاً آخر" });
  const b = (await q.one<{ id: string }>(
    `insert into business_profiles(owner_id, kind, name, slug, description, city_id, district_id, address, public_phone, public_email, website, commercial_register_no)
     values ($1,$2,$3,$4,nullif($5,''),$6,$7,nullif($8,''),nullif($9,''),nullif($10,''),nullif($11,''),nullif($12,'')) returning id`,
    [actor.id, d.kind, d.name, d.slug, d.description, d.cityId ?? null, d.districtId ?? null, d.address, d.publicPhone, d.publicEmail ?? "", d.website ?? "", d.commercialRegisterNo]))!;
  await q.exec(`insert into business_members(business_id, user_id, role, added_by) values ($1,$2,'owner',$2)`, [b.id, actor.id]);
  await q.exec(`update users set account_type = $2 where id = $1`, [actor.id, d.kind === "company" ? "business" : "merchant"]);
  return b.id;
}

export async function updateStore(q: Q, actor: Actor, businessId: string, input: unknown, images: { logo?: string; cover?: string } = {}) {
  await assertStoreRole(q, actor, businessId);
  const d = parse(storeSchema.omit({ slug: true, kind: true }), input);
  await q.exec(
    `update business_profiles set name=$2, description=nullif($3,''), city_id=$4, district_id=$5, address=nullif($6,''), public_phone=nullif($7,''),
       public_email=nullif($8,''), website=nullif($9,''), commercial_register_no=nullif($10,''),
       logo_url = coalesce($11, logo_url), cover_url = coalesce($12, cover_url) where id = $1`,
    [businessId, d.name, d.description, d.cityId ?? null, d.districtId ?? null, d.address, d.publicPhone, d.publicEmail ?? "", d.website ?? "",
      d.commercialRegisterNo, images.logo ?? null, images.cover ?? null]);
}

export async function requestVerification(q: Q, actor: Actor, businessId: string) {
  await assertStoreRole(q, actor, businessId, ["owner"]);
  const b = (await q.one<{ verification_status: string; commercial_register_no: string | null; name: string }>(
    `select verification_status, commercial_register_no, name from business_profiles where id = $1`, [businessId]))!;
  if (b.verification_status === "verified") throw conflict("المتجر موثق بالفعل");
  if (b.verification_status === "pending") throw conflict("طلب التوثيق قيد المراجعة");
  if (!b.commercial_register_no) throw invalid("أضف رقم السجل التجاري أولاً من إعدادات المتجر");
  await q.exec(`update business_profiles set verification_status = 'pending', verification_note = null where id = $1`, [businessId]);
  await notifyStaff(q, "businesses.verify", { type: "admin_verification", title: `طلب توثيق: ${b.name}`, link: `/admin/businesses` });
}

export async function reviewVerification(q: Q, actor: Actor, businessId: string, approve: boolean, note: string) {
  requirePermission(actor, "businesses.verify");
  const b = await q.one<{ owner_id: string; name: string }>(`select owner_id, name from business_profiles where id = $1`, [businessId]);
  if (!b) throw notFound();
  await q.exec(`update business_profiles set verification_status = $2, verification_note = nullif($3,''),
     verified_at = case when $2 = 'verified' then now() else null end, verified_by = case when $2 = 'verified' then $4::uuid else null end where id = $1`,
    [businessId, approve ? "verified" : "rejected", note, actor.id]);
  await audit(q, actor, approve ? "business.verify" : "business.reject_verification", "business", businessId, { note });
  await notify(q, b.owner_id, { type: "verification", title: approve ? `تم توثيق متجرك «${b.name}» ✅` : `لم يتم قبول طلب توثيق «${b.name}»`, body: note, link: `/dashboard/store` });
}

export async function listMembers(q: Q, businessId: string) {
  return q.many<{ user_id: string; name: string; phone: string; role: string; permissions: string[]; created_at: Date }>(
    `select m.user_id, p.display_name as name, u.phone, m.role, m.permissions, m.created_at from business_members m
       join users u on u.id = m.user_id join user_profiles p on p.user_id = m.user_id where m.business_id = $1 order by m.created_at`, [businessId]);
}

export const memberSchema = z.object({ phone: phoneSchema, role: z.enum(["manager", "staff"]) });

export async function addMember(q: Q, actor: Actor, businessId: string, input: unknown) {
  await assertStoreRole(q, actor, businessId, ["owner"]);
  const d = parse(memberSchema, input);
  const u = await q.one<{ id: string }>(`select id from users where phone = $1 and deleted_at is null and status = 'active'`, [d.phone]);
  if (!u) throw notFound("لا يوجد حساب بهذا الرقم. اطلب من العضو التسجيل في عكاظ أولاً.");
  if (u.id === actor.id) throw invalid("أنت مالك المتجر بالفعل");
  await q.exec(`insert into business_members(business_id, user_id, role, added_by) values ($1,$2,$3,$4)
     on conflict (business_id, user_id) do update set role = excluded.role`, [businessId, u.id, d.role, actor.id]);
  const b = (await q.one<{ name: string }>(`select name from business_profiles where id = $1`, [businessId]))!;
  await notify(q, u.id, { type: "team_added", title: `تمت إضافتك إلى فريق «${b.name}»`, body: d.role === "manager" ? "بصلاحية مدير" : "بصلاحية موظف", link: `/dashboard/store` });
}

export async function removeMember(q: Q, actor: Actor, businessId: string, userId: string) {
  await assertStoreRole(q, actor, businessId, ["owner"]);
  const n = await q.exec(`delete from business_members where business_id = $1 and user_id = $2 and role <> 'owner'`, [businessId, userId]);
  if (!n) throw notFound("العضو غير موجود أو لا يمكن إزالته");
}

export async function storeStats(q: Q, businessId: string) {
  return (await q.one<{ active: number; reserved: number; exchanged: number; views: number; offers_pending: number; offers_total: number; completed: number }>(
    `select count(*) filter (where status = 'active')::int active, count(*) filter (where status = 'reserved')::int reserved,
       count(*) filter (where status = 'exchanged')::int exchanged, coalesce(sum(view_count),0)::int views,
       (select count(*) from exchange_offers o join products p2 on p2.id = o.product_id where p2.business_id = $1 and o.status = 'pending')::int offers_pending,
       (select count(*) from exchange_offers o join products p2 on p2.id = o.product_id where p2.business_id = $1)::int offers_total,
       (select count(distinct ti.transaction_id) from transaction_items ti join products p3 on p3.id = ti.product_id
          join exchange_transactions t on t.id = ti.transaction_id where p3.business_id = $1 and t.status = 'completed')::int completed
     from products where business_id = $1 and deleted_at is null`, [businessId]))!;
}
