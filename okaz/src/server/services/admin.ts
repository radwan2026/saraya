import { z } from "zod";
import type { Q } from "../db";
import { requirePermission, type Actor } from "../auth/actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { parse, text } from "../validation";
import { audit } from "./audit";
import { notify } from "./notifications";
import { coerceSetting, DEFAULT_SETTINGS, type PlatformSettings } from "./settings";
import { expireOffersForProducts } from "./products";

export async function dashboardStats(q: Q) {
  type K = "users_total" | "users_active" | "users_new_week" | "products_active" | "products_pending" | "offers_total" | "offers_accepted" | "offers_closed" | "tx_total" | "tx_completed" | "tx_disputed" | "circles_total" | "stores_total" | "stores_pending" | "reports_open" | "revenue_confirmed" | "payments_pending";
  const s = (await q.one<Record<K, number>>(
    `select
      (select count(*) from users where deleted_at is null)::int users_total,
      (select count(*) from users where last_seen_at > now() - interval '30 days')::int users_active,
      (select count(*) from users where created_at > now() - interval '7 days')::int users_new_week,
      (select count(*) from products where status = 'active' and deleted_at is null)::int products_active,
      (select count(*) from products where status = 'pending_review')::int products_pending,
      (select count(*) from exchange_offers)::int offers_total,
      (select count(*) from exchange_offers where status = 'accepted')::int offers_accepted,
      (select count(*) from exchange_offers where status in ('accepted','rejected','countered','withdrawn','expired'))::int offers_closed,
      (select count(*) from exchange_transactions)::int tx_total,
      (select count(*) from exchange_transactions where status = 'completed')::int tx_completed,
      (select count(*) from exchange_transactions where status = 'disputed')::int tx_disputed,
      (select count(*) from exchange_groups)::int circles_total,
      (select count(*) from business_profiles where deleted_at is null)::int stores_total,
      (select count(*) from business_profiles where verification_status = 'pending')::int stores_pending,
      (select count(*) from reports where status in ('open','reviewing'))::int reports_open,
      (select coalesce(sum(amount),0) from payments where status = 'confirmed')::float revenue_confirmed,
      (select count(*) from payments where status = 'pending')::int payments_pending`))!;
  const growth = await q.many<{ day: string; users: number; products: number }>(
    `select to_char(d, 'MM-DD') as day,
        (select count(*) from users u where u.created_at::date = d)::int users,
        (select count(*) from products p where p.published_at::date = d)::int products
       from generate_series(current_date - 13, current_date, interval '1 day') d order by d`);
  const completionRate = s.offers_closed ? Math.round((s.offers_accepted / s.offers_closed) * 100) : 0;
  return { ...s, completionRate, growth };
}

// ───────── users ─────────
export async function listUsers(q: Q, f: { q?: string; status?: string; type?: string; page?: number }) {
  const params: unknown[] = [];
  const where = [`u.deleted_at is null`];
  if (f.q) { params.push(f.q); where.push(`(okaz_norm(p.display_name) like '%' || okaz_norm($${params.length}) || '%' or u.phone like '%' || $${params.length} || '%')`); }
  if (f.status) { params.push(f.status); where.push(`u.status = $${params.length}::user_status`); }
  if (f.type) { params.push(f.type); where.push(`u.account_type = $${params.length}::account_type`); }
  const page = Math.max(1, f.page ?? 1);
  return q.many<{ id: string; display_name: string; phone: string; account_type: string; status: string; created_at: Date; last_seen_at: Date | null;
    phone_verified: boolean; is_demo: boolean; roles: string[]; products: number; total: number }>(
    `select u.id, p.display_name, u.phone, u.account_type, u.status, u.created_at, u.last_seen_at, u.phone_verified_at is not null as phone_verified, u.is_demo,
       array(select r.code from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id) roles,
       (select count(*) from products x where x.owner_id = u.id and x.deleted_at is null)::int products, count(*) over()::int total
     from users u join user_profiles p on p.user_id = u.id where ${where.join(" and ")} order by u.created_at desc limit 50 offset ${(page - 1) * 50}`, params);
}

export async function setUserStatus(q: Q, actor: Actor, userId: string, status: "active" | "suspended" | "banned", reason: string) {
  requirePermission(actor, "users.manage");
  if (userId === actor.id) throw forbidden("لا يمكنك تغيير حالة حسابك");
  const target = await q.one<{ roles: string[] }>(`select array(select r.code from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = $1) roles`, [userId]);
  if (target?.roles.length && !actor.roles.includes("super_admin")) throw forbidden("فقط المدير العام يمكنه إيقاف حسابات فريق الإدارة");
  const n = await q.exec(`update users set status = $2 where id = $1`, [userId, status]);
  if (!n) throw notFound();
  if (status !== "active") {
    await q.elevated(() => q.exec(`update sessions set revoked_at = now() where user_id = $1 and revoked_at is null`, [userId]));
    const prods = await q.many<{ id: string }>(`update products set status = 'hidden', moderation_note = $2 where owner_id = $1 and status = 'active' returning id`, [userId, "حساب موقوف"]);
    if (prods.length) await expireOffersForProducts(q, prods.map((p) => p.id), "صاحب العرض لم يعد متاحاً");
  } else {
    await q.exec(`update products set status = 'active', moderation_note = null where owner_id = $1 and status = 'hidden' and moderation_note = 'حساب موقوف'`, [userId]);
  }
  await audit(q, actor, `user.${status}`, "user", userId, { reason });
}

export async function verifyUserPhoneManually(q: Q, actor: Actor, userId: string) {
  requirePermission(actor, "users.manage");
  await q.exec(`update users set phone_verified_at = coalesce(phone_verified_at, now()) where id = $1`, [userId]);
  await audit(q, actor, "user.verify_phone_manual", "user", userId);
}

// ───────── staff & roles (super admin) ─────────
export async function listStaff(q: Q) {
  return q.many<{ user_id: string; name: string; phone: string; role: string; role_name: string; created_at: Date }>(
    `select ur.user_id, p.display_name name, u.phone, r.code role, r.name_ar role_name, ur.created_at from user_roles ur
       join roles r on r.id = ur.role_id join users u on u.id = ur.user_id join user_profiles p on p.user_id = ur.user_id order by ur.created_at`);
}

export async function listRoles(q: Q) {
  return q.many<{ id: number; code: string; name_ar: string; permissions: string[] }>(
    `select r.id, r.code, r.name_ar, array(select p.code from role_permissions rp join permissions p on p.id = rp.permission_id where rp.role_id = r.id order by p.code) permissions
       from roles r order by r.id`);
}
export async function listPermissions(q: Q) {
  return q.many<{ id: number; code: string; description: string }>(`select * from permissions order by code`);
}

export async function grantRole(q: Q, actor: Actor, phone: string, roleCode: string) {
  if (!actor.roles.includes("super_admin")) throw forbidden("إدارة المشرفين متاحة للمدير العام فقط");
  const u = await q.one<{ id: string }>(`select id from users where phone = $1`, [phone]);
  if (!u) throw notFound("لا يوجد مستخدم بهذا الرقم");
  const r = await q.one<{ id: number }>(`select id from roles where code = $1`, [roleCode]);
  if (!r) throw invalid("دور غير صالح");
  await q.exec(`insert into user_roles(user_id, role_id, granted_by) values ($1,$2,$3) on conflict do nothing`, [u.id, r.id, actor.id]);
  await audit(q, actor, "role.grant", "user", u.id, { role: roleCode });
  await notify(q, u.id, { type: "role", title: "تم منحك صلاحيات إدارية في عكاظ", link: "/admin" });
}

export async function revokeRole(q: Q, actor: Actor, userId: string, roleCode: string) {
  if (!actor.roles.includes("super_admin")) throw forbidden("إدارة المشرفين متاحة للمدير العام فقط");
  if (userId === actor.id && roleCode === "super_admin") throw forbidden("لا يمكنك سحب صلاحية المدير العام من نفسك");
  if (roleCode === "super_admin") {
    const n = (await q.one<{ n: number }>(`select count(*)::int n from user_roles ur join roles r on r.id = ur.role_id where r.code = 'super_admin'`))!.n;
    if (n <= 1) throw conflict("يجب أن يبقى مدير عام واحد على الأقل");
  }
  await q.exec(`delete from user_roles where user_id = $1 and role_id = (select id from roles where code = $2)`, [userId, roleCode]);
  await audit(q, actor, "role.revoke", "user", userId, { role: roleCode });
}

export async function setRolePermissions(q: Q, actor: Actor, roleId: number, permissionCodes: string[]) {
  if (!actor.roles.includes("super_admin")) throw forbidden();
  const r = await q.one<{ code: string }>(`select code from roles where id = $1`, [roleId]);
  if (!r) throw notFound();
  if (r.code === "super_admin") throw forbidden("صلاحيات المدير العام ثابتة");
  await q.exec(`delete from role_permissions where role_id = $1`, [roleId]);
  await q.exec(`insert into role_permissions(role_id, permission_id) select $1, id from permissions where code = any($2)`, [roleId, permissionCodes]);
  await audit(q, actor, "role.permissions", "role", String(roleId), { permissions: permissionCodes });
}

// ───────── taxonomy ─────────
const catSchema = z.object({
  name_ar: text(60, 2), name_en: text(60, 2), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "رابط غير صالح"),
  icon: z.string().trim().regex(/^[a-z0-9-]{2,40}$/).default("tag"), sort: z.preprocess(Number, z.number().int()).default(0),
  is_service: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
});
export async function upsertCategory(q: Q, actor: Actor, id: number | null, input: unknown) {
  requirePermission(actor, "categories.manage");
  const d = parse(catSchema, input);
  if (id) await q.exec(`update categories set name_ar=$2, name_en=$3, slug=$4, icon=$5, sort=$6, is_service=$7 where id=$1`, [id, d.name_ar, d.name_en, d.slug, d.icon, d.sort, d.is_service]);
  else await q.exec(`insert into categories(name_ar, name_en, slug, icon, sort, is_service) values ($1,$2,$3,$4,$5,$6)`, [d.name_ar, d.name_en, d.slug, d.icon, d.sort, d.is_service]);
  await audit(q, actor, id ? "category.update" : "category.create", "category", id ? String(id) : d.slug, d);
}
export async function toggleCategory(q: Q, actor: Actor, id: number) {
  requirePermission(actor, "categories.manage");
  await q.exec(`update categories set is_active = not is_active where id = $1`, [id]);
  await audit(q, actor, "category.toggle", "category", String(id));
}
export async function addSubcategory(q: Q, actor: Actor, categoryId: number, nameAr: string, slug: string) {
  requirePermission(actor, "categories.manage");
  const d = parse(z.object({ name: text(60, 2), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "رابط غير صالح") }), { name: nameAr, slug });
  await q.exec(`insert into subcategories(category_id, name_ar, slug) values ($1,$2,$3)`, [categoryId, d.name, d.slug]);
  await audit(q, actor, "subcategory.create", "category", String(categoryId), d);
}
export async function toggleSubcategory(q: Q, actor: Actor, id: number) {
  requirePermission(actor, "categories.manage");
  await q.exec(`update subcategories set is_active = not is_active where id = $1`, [id]);
  await audit(q, actor, "subcategory.toggle", "subcategory", String(id));
}
export async function addCity(q: Q, actor: Actor, nameAr: string, nameEn: string, slug: string) {
  requirePermission(actor, "cities.manage");
  const d = parse(z.object({ a: text(60, 2), e: text(60, 2), s: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "رابط غير صالح") }), { a: nameAr, e: nameEn, s: slug });
  await q.exec(`insert into cities(name_ar, name_en, slug, sort) values ($1,$2,$3,(select coalesce(max(sort),0)+1 from cities))`, [d.a, d.e, d.s]);
  await audit(q, actor, "city.create", "city", d.s, d);
}
export async function toggleCity(q: Q, actor: Actor, id: number) {
  requirePermission(actor, "cities.manage");
  await q.exec(`update cities set is_active = not is_active where id = $1`, [id]);
  await audit(q, actor, "city.toggle", "city", String(id));
}
export async function addDistrict(q: Q, actor: Actor, cityId: number, nameAr: string) {
  requirePermission(actor, "cities.manage");
  const name = parse(text(60, 2), nameAr);
  await q.exec(`insert into districts(city_id, name_ar) values ($1,$2) on conflict do nothing`, [cityId, name]);
  await audit(q, actor, "district.create", "city", String(cityId), { name });
}

// ───────── settings ─────────
export async function updateSettings(q: Q, actor: Actor, form: Record<string, string>) {
  requirePermission(actor, "settings.manage");
  const changed: Record<string, unknown> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof PlatformSettings)[]) {
    const isBool = typeof DEFAULT_SETTINGS[key] === "boolean";
    if (!(key in form) && !isBool) continue;
    let value: unknown;
    try { value = coerceSetting(key, form[key] ?? "false"); } catch (e) { throw invalid(`${key}: ${(e as Error).message}`); }
    await q.exec(`insert into platform_settings(key, value, updated_by) values ($1,$2,$3)
       on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`, [key, JSON.stringify(value), actor.id]);
    changed[key] = value;
  }
  await audit(q, actor, "settings.update", "settings", null, changed);
}

// ───────── lists ─────────
export async function listAudit(q: Q, f: { q?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  return q.many<{ id: number; action: string; target_type: string | null; target_id: string | null; data: unknown; created_at: Date; actor_name: string | null; total: number }>(
    `select a.id, a.action, a.target_type, a.target_id, a.data, a.created_at, p.display_name actor_name, count(*) over()::int total
       from audit_logs a left join user_profiles p on p.user_id = a.actor_id
      where ($1::text is null or a.action ilike '%' || $1 || '%' or a.target_id = $1) order by a.id desc limit 50 offset ${(page - 1) * 50}`, [f.q || null]);
}

export async function listReports(q: Q, status?: string) {
  return q.many<{ id: string; target_type: string; target_id: string; reason: string; details: string | null; status: string; created_at: Date;
    reporter_name: string; reporter_id: string; resolution_note: string | null; target_label: string | null; conversation_id: string | null }>(
    `select r.*, p.display_name reporter_name,
       case r.target_type
         when 'product' then (select title from products where id = r.target_id)
         when 'user' then (select display_name from user_profiles where user_id = r.target_id)
         when 'business' then (select name from business_profiles where id = r.target_id)
         when 'message' then (select left(body, 80) from messages where id = r.target_id)
         when 'review' then (select left(comment, 80) from reviews where id = r.target_id) end as target_label,
       case r.target_type when 'conversation' then r.target_id when 'message' then (select conversation_id from messages where id = r.target_id) end as conversation_id
     from reports r join user_profiles p on p.user_id = r.reporter_id
     where ($1::text is null or r.status = $1::report_status) order by (r.status in ('open','reviewing')) desc, r.created_at desc limit 200`, [status || null]);
}

export async function adminProducts(q: Q, f: { q?: string; status?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  return q.many<{ id: string; title: string; status: string; owner_name: string; owner_id: string; created_at: Date; estimated_value: string; is_demo: boolean;
    reports: number; image_url: string | null; total: number; category: string | null }>(
    `select p.id, p.title, p.status, up.display_name owner_name, p.owner_id, p.created_at, p.estimated_value, p.is_demo, c.name_ar category,
       (select url from product_images i where i.product_id = p.id order by sort limit 1) image_url,
       (select count(*) from reports r where r.target_type = 'product' and r.target_id = p.id and r.status in ('open','reviewing'))::int reports,
       count(*) over()::int total
     from products p join user_profiles up on up.user_id = p.owner_id left join categories c on c.id = p.category_id
     where p.deleted_at is null and p.status <> 'draft' and ($1::text is null or okaz_norm(p.title) like '%' || okaz_norm($1) || '%')
       and ($2::text is null or p.status = $2::product_status)
     order by (p.status = 'pending_review') desc, p.created_at desc limit 50 offset ${(page - 1) * 50}`, [f.q || null, f.status || null]);
}

export async function adminOffers(q: Q, status?: string) {
  return q.many<{ id: string; status: string; product_title: string; from_name: string; to_name: string; created_at: Date; cash_difference: string }>(
    `select o.id, o.status, p.title product_title, f.display_name from_name, t.display_name to_name, o.created_at, o.cash_difference
       from exchange_offers o join products p on p.id = o.product_id join user_profiles f on f.user_id = o.from_user_id join user_profiles t on t.user_id = o.to_user_id
      where ($1::text is null or o.status = $1::offer_status) order by o.created_at desc limit 200`, [status || null]);
}

export async function adminTransactions(q: Q, status?: string) {
  return q.many<{ id: string; code: string; status: string; created_at: Date; is_circle: boolean; parties: string[]; dispute_reason: string | null }>(
    `select t.id, t.code, t.status, t.created_at, t.group_id is not null is_circle, t.dispute_reason,
       array(select up.display_name from transaction_parties tp join user_profiles up on up.user_id = tp.user_id where tp.transaction_id = t.id) parties
     from exchange_transactions t where ($1::text is null or t.status = $1::transaction_status)
     order by (t.status = 'disputed') desc, t.updated_at desc limit 200`, [status || null]);
}

export async function adminCircles(q: Q) {
  return q.many<{ id: string; status: string; created_at: Date; score: string; members: { name: string; status: string }[] }>(
    `select g.id, g.status, g.created_at, g.score,
       coalesce((select json_agg(json_build_object('name', up.display_name, 'status', m.status) order by m.position)
         from exchange_group_members m join user_profiles up on up.user_id = m.user_id where m.group_id = g.id), '[]') members
     from exchange_groups g order by g.created_at desc limit 200`);
}

export async function adminBusinesses(q: Q, status?: string) {
  return q.many<{ id: string; name: string; slug: string; kind: string; verification_status: string; commercial_register_no: string | null; owner_name: string; created_at: Date; products: number }>(
    `select b.id, b.name, b.slug, b.kind, b.verification_status, b.commercial_register_no, up.display_name owner_name, b.created_at,
       (select count(*) from products p where p.business_id = b.id and p.deleted_at is null)::int products
     from business_profiles b join user_profiles up on up.user_id = b.owner_id
     where b.deleted_at is null and ($1::text is null or b.verification_status = $1::verification_status)
     order by (b.verification_status = 'pending') desc, b.created_at desc`, [status || null]);
}

export async function adminPayments(q: Q, status?: string) {
  return q.many<{ id: string; amount: string; purpose: string; status: string; method: string; note: string | null; provider_ref: string | null; created_at: Date;
    user_name: string; is_electronically_processed: boolean }>(
    `select pa.*, up.display_name user_name from payments pa join user_profiles up on up.user_id = pa.user_id
      where ($1::text is null or pa.status = $1::payment_status) order by (pa.status = 'pending') desc, pa.created_at desc limit 200`, [status || null]);
}

export async function adminAds(q: Q) {
  return q.many<{ id: string; placement: string; status: string; title: string | null; product_title: string | null; product_id: string | null; plan_name: string | null;
    starts_at: Date | null; ends_at: Date | null; link_url: string | null; image_url: string | null }>(
    `select a.id, a.placement, a.status, a.title, p.title product_title, a.product_id, sp.name_ar plan_name, a.starts_at, a.ends_at, a.link_url, a.image_url
       from advertisements a left join products p on p.id = a.product_id left join subscription_plans sp on sp.id = a.plan_id order by a.created_at desc limit 200`);
}

export const bannerSchema = z.object({
  title: text(100, 2), link_url: z.string().trim().max(300).regex(/^(\/[^\s]*|https:\/\/[^\s]+)$/, "رابط غير صالح"),
  placement: z.enum(["home_banner", "category_sponsor"]), days: z.preprocess(Number, z.number().int().min(1).max(365)),
});
export async function createBanner(q: Q, actor: Actor, input: unknown, imageUrl: string | null) {
  requirePermission(actor, "ads.manage");
  const d = parse(bannerSchema, input);
  await q.exec(`insert into advertisements(placement, title, link_url, image_url, status, starts_at, ends_at, user_id) values ($1,$2,$3,$4,'active',now(), now() + ($5 || ' days')::interval, $6)`,
    [d.placement, d.title, d.link_url, imageUrl, String(d.days), actor.id]);
  await audit(q, actor, "ad.create", "advertisement", null, d);
}
export async function setAdStatus(q: Q, actor: Actor, id: string, status: "cancelled" | "active") {
  requirePermission(actor, "ads.manage");
  const ad = await q.one<{ product_id: string | null }>(`update advertisements set status = $2 where id = $1 returning product_id`, [id, status]);
  if (ad?.product_id && status === "cancelled") await q.exec(`update products set featured_until = null where id = $1`, [ad.product_id]);
  await audit(q, actor, `ad.${status}`, "advertisement", id);
}

export async function activeBanners(q: Q) {
  return q.many<{ id: string; title: string; link_url: string; image_url: string | null }>(
    `select id, title, link_url, image_url from advertisements where placement = 'home_banner' and status = 'active' and (ends_at is null or ends_at > now()) order by created_at desc limit 3`);
}

export async function reportsAnalytics(q: Q) {
  const byCategory = await q.many<{ name: string; products: number; completed: number }>(
    `select c.name_ar name, count(p.id)::int products,
       (select count(*) from transaction_items ti join products p2 on p2.id = ti.product_id join exchange_transactions t on t.id = ti.transaction_id
         where p2.category_id = c.id and t.status = 'completed')::int completed
     from categories c left join products p on p.category_id = c.id and p.status = 'active' and p.deleted_at is null group by c.id order by products desc`);
  const byCity = await q.many<{ name: string; products: number; users: number }>(
    `select ci.name_ar name, (select count(*) from products p where p.city_id = ci.id and p.status = 'active')::int products,
       (select count(*) from user_profiles up where up.city_id = ci.id)::int users from cities ci order by products desc`);
  const txByStatus = await q.many<{ status: string; n: number }>(`select status::text, count(*)::int n from exchange_transactions group by status order by n desc`);
  const revenueByMonth = await q.many<{ month: string; total: number }>(
    `select to_char(confirmed_at, 'YYYY-MM') as month, sum(amount)::float as total from payments where status = 'confirmed' group by 1 order by 1 desc limit 12`);
  return { byCategory, byCity, txByStatus, revenueByMonth };
}
