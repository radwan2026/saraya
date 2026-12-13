import { z } from "zod";
import type { Q } from "../db";
import { requirePermission, type Actor } from "../auth/actor";
import { can } from "../auth/actor";
import { conflict, forbidden, invalid, notFound } from "../errors";
import { bool, money, optionalInt, parse, text } from "../validation";
import { getSettings } from "./settings";
import { notify } from "./notifications";
import { audit } from "./audit";

export const KINDS = ["product", "service", "skill", "equipment", "stock"] as const;
export const CONDITIONS = ["new", "like_new", "good", "needs_repair", "not_applicable"] as const;
export type ListingKind = (typeof KINDS)[number];

export type ProductCard = {
  id: string; title: string; kind: ListingKind; condition: string; estimated_value: string; status: string;
  city_name: string | null; district_name: string | null; category_name: string | null; category_slug: string | null;
  image_url: string | null; owner_id: string; owner_name: string; owner_type: string; business_name: string | null; business_slug: string | null;
  accepts_direct: boolean; accepts_cash_difference: boolean; accepts_multi_party: boolean;
  is_featured: boolean; is_demo: boolean; published_at: Date | null; created_at: Date; wanted_description: string | null;
  wanted_categories: string[]; is_saved: boolean;
};

const CARD_SELECT = `
  p.id, p.title, p.kind, p.condition, p.estimated_value, p.status, p.owner_id, p.accepts_direct, p.accepts_cash_difference,
  p.accepts_multi_party, p.is_demo, p.published_at, p.created_at, p.wanted_description,
  (p.featured_until is not null and p.featured_until > now()) as is_featured,
  ci.name_ar as city_name, di.name_ar as district_name, ca.name_ar as category_name, ca.slug as category_slug,
  (select url from product_images i where i.product_id = p.id order by sort, created_at limit 1) as image_url,
  up.display_name as owner_name, u.account_type as owner_type, b.name as business_name, b.slug as business_slug,
  array(select wc.name_ar from product_wanted_items w join categories wc on wc.id = w.category_id where w.product_id = p.id) as wanted_categories,
  exists(select 1 from saved_products sp where sp.product_id = p.id and sp.user_id = app_uid()) as is_saved`;
const CARD_FROM = `
  from products p
  join users u on u.id = p.owner_id
  join user_profiles up on up.user_id = p.owner_id
  left join business_profiles b on b.id = p.business_id and b.deleted_at is null
  left join cities ci on ci.id = p.city_id
  left join districts di on di.id = p.district_id
  left join categories ca on ca.id = p.category_id`;

// ───────────────────────── search ─────────────────────────
export const filtersSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().max(60).optional(),
  sub: optionalInt,
  city: z.string().max(60).optional(),
  district: optionalInt,
  minValue: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().min(0).optional()),
  maxValue: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().min(0).optional()),
  condition: z.enum(CONDITIONS).optional().catch(undefined),
  kind: z.enum(KINDS).optional().catch(undefined),
  exchange: z.enum(["direct", "cash", "multi"]).optional().catch(undefined),
  seller: z.enum(["individual", "merchant", "business"]).optional().catch(undefined),
  featured: z.preprocess((v) => v === "1" || v === "true" || v === true, z.boolean()).optional(),
  sort: z.enum(["newest", "featured", "value_asc", "value_desc"]).optional().catch("newest"),
  page: z.preprocess((v) => Math.max(1, Number(v) || 1), z.number().int()).optional(),
  owner: z.string().uuid().optional().catch(undefined),
  business: z.string().uuid().optional().catch(undefined),
});
export type Filters = z.infer<typeof filtersSchema>;

export function parseFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (v != null && v !== "") flat[k] = Array.isArray(v) ? v[0] : v;
  const r = filtersSchema.safeParse(flat);
  return r.success ? r.data : {};
}

export async function searchProducts(q: Q, f: Filters, pageSize = 24) {
  const where: string[] = [`p.status = 'active'`, `p.deleted_at is null`, `u.status = 'active'`, `u.deleted_at is null`];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace(/\$\?/g, `$${params.length}`)); };

  if (f.q) {
    // each term must appear (Arabic-normalised) in title/description/wants, or in the owner/store name
    for (const term of f.q.split(/\s+/).filter(Boolean).slice(0, 6)) {
      add(`(okaz_norm(p.title || ' ' || p.description || ' ' || coalesce(p.wanted_description,'')) like '%' || okaz_norm($?) || '%'
            or okaz_norm(up.display_name || ' ' || coalesce(b.name,'')) like '%' || okaz_norm($?) || '%'
            or exists (select 1 from product_wanted_items w where w.product_id = p.id and okaz_norm(w.keywords) like '%' || okaz_norm($?) || '%'))`,
        term.replace(/[%_\\]/g, ""));
    }
  }
  if (f.category) add(`ca.slug = $?`, f.category);
  if (f.sub) add(`p.subcategory_id = $?`, f.sub);
  if (f.city) add(`ci.slug = $?`, f.city);
  if (f.district) add(`p.district_id = $?`, f.district);
  if (f.minValue != null) add(`p.estimated_value >= $?`, f.minValue);
  if (f.maxValue != null) add(`p.estimated_value <= $?`, f.maxValue);
  if (f.condition) add(`p.condition = $?`, f.condition);
  if (f.kind) add(`p.kind = $?`, f.kind);
  if (f.exchange === "direct") where.push(`p.accepts_direct`);
  if (f.exchange === "cash") where.push(`p.accepts_cash_difference`);
  if (f.exchange === "multi") where.push(`p.accepts_multi_party`);
  if (f.seller) add(`u.account_type = $?`, f.seller);
  if (f.featured) where.push(`p.featured_until > now()`);
  if (f.owner) add(`p.owner_id = $?`, f.owner);
  if (f.business) add(`p.business_id = $?`, f.business);

  const order = {
    newest: `(p.featured_until > now()) desc nulls last, p.published_at desc`,
    featured: `(p.featured_until > now()) desc nulls last, p.published_at desc`,
    value_asc: `p.estimated_value asc, p.published_at desc`,
    value_desc: `p.estimated_value desc, p.published_at desc`,
  }[f.sort ?? "newest"];
  const page = f.page ?? 1;
  const w = where.join(" and ");
  const [items, total] = await Promise.all([
    q.many<ProductCard>(`select ${CARD_SELECT} ${CARD_FROM} where ${w} order by ${order} limit ${pageSize} offset ${(page - 1) * pageSize}`, params),
    q.one<{ n: number }>(`select count(*)::int as n ${CARD_FROM} where ${w}`, params),
  ]);
  return { items, total: total?.n ?? 0, page, pageSize, pages: Math.max(1, Math.ceil((total?.n ?? 0) / pageSize)) };
}

export async function homeSections(q: Q, cityId?: number | null) {
  const base = `select ${CARD_SELECT} ${CARD_FROM} where p.status = 'active' and p.deleted_at is null and u.status = 'active'`;
  const [featured, latest, nearby, services] = await Promise.all([
    q.many<ProductCard>(`${base} and p.featured_until > now() order by p.featured_until desc limit 8`),
    q.many<ProductCard>(`${base} order by p.published_at desc limit 8`),
    cityId ? q.many<ProductCard>(`${base} and p.city_id = $1 order by p.published_at desc limit 8`, [cityId]) : Promise.resolve([]),
    q.many<ProductCard>(`${base} and p.kind in ('service','skill') order by p.published_at desc limit 8`),
  ]);
  return { featured, latest, nearby, services };
}

export async function listOwnerProducts(q: Q, ownerId: string, statuses?: string[]) {
  return q.many<ProductCard & { draft_step: number; offer_count: number }>(
    `select ${CARD_SELECT}, p.draft_step,
       (select count(*) from exchange_offers o where o.product_id = p.id and o.status = 'pending')::int as offer_count
     ${CARD_FROM} where p.owner_id = $1 and p.deleted_at is null ${statuses ? `and p.status = any($2)` : ""}
     order by p.updated_at desc`,
    statuses ? [ownerId, statuses] : [ownerId],
  );
}

// ───────────────────────── detail ─────────────────────────
export type ProductDetail = ProductCard & {
  description: string; quantity: number; negotiable: boolean; category_id: number | null; subcategory_id: number | null;
  subcategory_name: string | null; city_id: number | null; district_id: number | null; business_id: string | null;
  view_count: number; draft_step: number; moderation_note: string | null; featured_until: Date | null;
  owner_avatar: string | null; owner_joined: Date; owner_verified_phone: boolean; owner_is_demo: boolean;
  business_verified: boolean; avg_rating: string; review_count: number; completed_count: number;
  images: { id: string; url: string; width: number | null; height: number | null }[];
  wanted: { id: string; category_id: number | null; category_name: string | null; subcategory_id: number | null; keywords: string | null }[];
};

export async function getProduct(q: Q, id: string, viewer: Actor | null): Promise<ProductDetail> {
  if (!z.string().uuid().safeParse(id).success) throw notFound("العرض غير موجود");
  const p = await q.one<ProductDetail>(
    `select ${CARD_SELECT}, p.description, p.quantity, p.negotiable, p.category_id, p.subcategory_id, p.city_id, p.district_id,
       p.business_id, p.view_count, p.draft_step, p.moderation_note, p.featured_until, sc.name_ar as subcategory_name,
       up.avatar_url as owner_avatar, u.created_at as owner_joined, (u.phone_verified_at is not null) as owner_verified_phone,
       u.is_demo as owner_is_demo, coalesce(b.verification_status = 'verified', false) as business_verified,
       t.avg_rating, t.review_count, t.completed_count,
       coalesce((select json_agg(json_build_object('id', i.id, 'url', i.url, 'width', i.width, 'height', i.height) order by i.sort, i.created_at)
         from product_images i where i.product_id = p.id), '[]') as images,
       coalesce((select json_agg(json_build_object('id', w.id, 'category_id', w.category_id, 'category_name', wc.name_ar,
           'subcategory_id', w.subcategory_id, 'keywords', w.keywords) order by w.created_at)
         from product_wanted_items w left join categories wc on wc.id = w.category_id where w.product_id = p.id), '[]') as wanted
     ${CARD_FROM}
     left join subcategories sc on sc.id = p.subcategory_id
     join user_trust t on t.user_id = p.owner_id
     where p.id = $1 and p.deleted_at is null`,
    [id],
  );
  if (!p) throw notFound("العرض غير موجود");
  const isOwner = viewer?.id === p.owner_id;
  const visible = ["active", "reserved", "exchanged"].includes(p.status);
  if (!visible && !isOwner && !can(viewer, "products.moderate")) throw notFound("العرض غير موجود");
  return p;
}

export async function recordView(q: Q, id: string) {
  await q.elevated(() => q.exec(`update products set view_count = view_count + 1 where id = $1 and status = 'active'`, [id]));
}

// ───────────────────────── authoring ─────────────────────────
async function canManageBusiness(q: Q, actor: Actor, businessId: string) {
  const m = await q.one(`select 1 from business_members where business_id = $1 and user_id = $2 and role in ('owner','manager')`, [businessId, actor.id]);
  return !!m;
}

/** Owner, or manager of the product's store. */
export async function assertCanEdit(q: Q, actor: Actor, productId: string) {
  const p = await q.one<{ owner_id: string; business_id: string | null; status: string }>(
    `select owner_id, business_id, status from products where id = $1 and deleted_at is null`, [productId]);
  if (!p) throw notFound("العرض غير موجود");
  if (p.owner_id === actor.id) return p;
  if (p.business_id && (await canManageBusiness(q, actor, p.business_id))) return p;
  throw forbidden("لا يمكنك تعديل عرض لا تملكه");
}

const step1Schema = z.object({
  kind: z.enum(KINDS, { message: "اختر نوع العرض" }),
  title: text(120, 3, "عنوان العرض يجب أن يكون 3 أحرف على الأقل"),
  categoryId: z.preprocess((v) => Number(v) || undefined, z.number({ message: "اختر التصنيف" }).int().positive("اختر التصنيف")),
  subcategoryId: optionalInt,
  businessId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
});
const step2Schema = z.object({
  description: text(5000, 10, "اكتب وصفاً لا يقل عن 10 أحرف"),
  condition: z.enum(CONDITIONS, { message: "اختر حالة العرض" }),
  quantity: z.preprocess((v) => (v === "" || v == null ? 1 : Number(v)), z.number().int("الكمية عدد صحيح").min(1, "الكمية 1 على الأقل").max(100000)),
});
const step3Schema = z.object({
  estimatedValue: money,
  cityId: z.preprocess((v) => Number(v) || undefined, z.number({ message: "اختر المدينة" }).int().positive()),
  districtId: optionalInt,
  negotiable: bool,
});
const step4Schema = z.object({
  wantedDescription: text(1000).optional().default(""),
  wantedCategoryIds: z.array(z.preprocess(Number, z.number().int().positive())).max(5, "اختر 5 تصنيفات كحد أقصى").default([]),
  wantedKeywords: text(200).optional().default(""),
  acceptsDirect: bool,
  acceptsCashDifference: bool,
  acceptsMultiParty: bool,
});
export const STEP_SCHEMAS = { 1: step1Schema, 2: step2Schema, 3: step3Schema, 4: step4Schema } as const;

async function validateTaxonomy(q: Q, categoryId?: number, subcategoryId?: number) {
  if (categoryId && !(await q.one(`select 1 from categories where id = $1 and is_active`, [categoryId]))) throw invalid("التصنيف غير صالح", { categoryId: "التصنيف غير صالح" });
  if (subcategoryId && !(await q.one(`select 1 from subcategories where id = $1 and category_id = $2`, [subcategoryId, categoryId]))) {
    throw invalid("التصنيف الفرعي لا يتبع التصنيف المختار", { subcategoryId: "التصنيف الفرعي غير صالح" });
  }
}

export async function createDraft(q: Q, actor: Actor, input: unknown) {
  const d = parse(step1Schema, input);
  await validateTaxonomy(q, d.categoryId, d.subcategoryId);
  if (d.businessId && !(await canManageBusiness(q, actor, d.businessId))) throw forbidden("لا يمكنك النشر باسم هذا المتجر");
  const isService = d.kind === "service" || d.kind === "skill";
  const city = await q.one<{ city_id: number | null; district_id: number | null }>(`select city_id, district_id from user_profiles where user_id = $1`, [actor.id]);
  const row = await q.one<{ id: string }>(
    `insert into products(owner_id, business_id, kind, title, category_id, subcategory_id, condition, city_id, district_id, status, draft_step)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',2) returning id`,
    [actor.id, d.businessId ?? null, d.kind, d.title, d.categoryId, d.subcategoryId ?? null, isService ? "not_applicable" : "good",
      city?.city_id ?? null, city?.district_id ?? null],
  );
  return row!.id;
}

export async function saveStep(q: Q, actor: Actor, productId: string, step: 1 | 2 | 3 | 4, input: unknown) {
  const p = await assertCanEdit(q, actor, productId);
  const nextStep = Math.min(5, step + 1);
  const bump = p.status === "draft" ? `, draft_step = greatest(draft_step, ${nextStep})` : "";
  if (step === 1) {
    const d = parse(step1Schema, input);
    await validateTaxonomy(q, d.categoryId, d.subcategoryId);
    await q.exec(`update products set kind=$2, title=$3, category_id=$4, subcategory_id=$5 ${bump} where id=$1`,
      [productId, d.kind, d.title, d.categoryId, d.subcategoryId ?? null]);
  } else if (step === 2) {
    const d = parse(step2Schema, input);
    await q.exec(`update products set description=$2, condition=$3, quantity=$4 ${bump} where id=$1`, [productId, d.description, d.condition, d.quantity]);
  } else if (step === 3) {
    const d = parse(step3Schema, input);
    if (d.districtId && !(await q.one(`select 1 from districts where id=$1 and city_id=$2`, [d.districtId, d.cityId]))) {
      throw invalid("المنطقة لا تتبع المدينة المختارة", { districtId: "المنطقة غير صالحة" });
    }
    await q.exec(`update products set estimated_value=$2, city_id=$3, district_id=$4, negotiable=$5 ${bump} where id=$1`,
      [productId, d.estimatedValue, d.cityId, d.districtId ?? null, d.negotiable]);
  } else {
    const d = parse(step4Schema, input);
    if (!d.acceptsDirect && !d.acceptsMultiParty) throw invalid("اختر نوع تبادل واحداً على الأقل (مباشر أو متعدد الأطراف)");
    if (!d.wantedDescription && !d.wantedCategoryIds.length && !d.wantedKeywords) {
      throw invalid("حدد ما تريده مقابل هذا العرض (وصف أو تصنيف أو كلمات)", { wantedDescription: "مطلوب" });
    }
    await q.exec(`update products set wanted_description=nullif($2,''), accepts_direct=$3, accepts_cash_difference=$4, accepts_multi_party=$5 ${bump} where id=$1`,
      [productId, d.wantedDescription, d.acceptsDirect, d.acceptsCashDifference, d.acceptsMultiParty]);
    await q.exec(`delete from product_wanted_items where product_id = $1`, [productId]);
    for (const cid of [...new Set(d.wantedCategoryIds)]) {
      await q.exec(`insert into product_wanted_items(product_id, category_id) select $1, id from categories where id = $2`, [productId, cid]);
    }
    if (d.wantedKeywords) await q.exec(`insert into product_wanted_items(product_id, keywords) values ($1,$2)`, [productId, d.wantedKeywords]);
  }
}

export async function addImage(q: Q, actor: Actor, productId: string, img: { url: string; width: number; height: number }) {
  await assertCanEdit(q, actor, productId);
  const s = await getSettings(q);
  const n = (await q.one<{ n: number }>(`select count(*)::int n from product_images where product_id = $1`, [productId]))!.n;
  if (n >= s.max_images_per_product) throw invalid(`الحد الأقصى ${s.max_images_per_product} صور لكل عرض`);
  await q.exec(`insert into product_images(product_id, url, width, height, sort) values ($1,$2,$3,$4,$5)`, [productId, img.url, img.width, img.height, n]);
}

export async function removeImage(q: Q, actor: Actor, imageId: string) {
  const img = await q.one<{ product_id: string }>(`select product_id from product_images where id = $1`, [imageId]);
  if (!img) throw notFound();
  await assertCanEdit(q, actor, img.product_id);
  await q.exec(`delete from product_images where id = $1`, [imageId]);
}

export async function makeCover(q: Q, actor: Actor, imageId: string) {
  const img = await q.one<{ product_id: string }>(`select product_id from product_images where id = $1`, [imageId]);
  if (!img) throw notFound();
  await assertCanEdit(q, actor, img.product_id);
  await q.exec(`update product_images set sort = case when id = $1 then 0 else sort + 1 end where product_id = $2`, [imageId, img.product_id]);
}

export async function activeListingLimit(q: Q, actor: Actor) {
  const s = await getSettings(q);
  const plan = await q.one<{ max_active_listings: number | null }>(
    `select sp.max_active_listings from subscriptions su join subscription_plans sp on sp.id = su.plan_id
      where su.user_id = $1 and su.status = 'active' and su.ends_at > now() order by sp.max_active_listings desc nulls first limit 1`,
    [actor.id]);
  if (plan) return plan.max_active_listings; // null = unlimited
  return s.free_active_listing_limit;
}

export async function publish(q: Q, actor: Actor, productId: string) {
  await assertCanEdit(q, actor, productId);
  const s = await getSettings(q);
  if (s.require_phone_verification && !actor.phoneVerified) throw forbidden("يرجى توثيق رقم هاتفك قبل نشر العروض");
  const p = (await q.one<{ status: string; kind: string; title: string; description: string; category_id: number | null; city_id: number | null;
    wanted_description: string | null; images: number; wants: number; owner_id: string }>(
    `select status, kind, title, description, category_id, city_id, wanted_description, owner_id,
       (select count(*) from product_images where product_id = p.id)::int images,
       (select count(*) from product_wanted_items where product_id = p.id)::int wants
     from products p where id = $1`, [productId]))!;
  if (!["draft", "archived"].includes(p.status)) throw conflict("هذا العرض منشور بالفعل");
  const missing: string[] = [];
  if (!p.category_id) missing.push("التصنيف");
  if (p.description.length < 10) missing.push("الوصف");
  if (!p.city_id) missing.push("المدينة");
  if (!p.wanted_description && !p.wants) missing.push("ما تريده مقابل العرض");
  if (p.images < 1 && !["service", "skill"].includes(p.kind)) missing.push("صورة واحدة على الأقل");
  if (missing.length) throw invalid(`أكمل البيانات التالية قبل النشر: ${missing.join("، ")}`);
  const limit = await activeListingLimit(q, actor);
  if (limit != null) {
    const active = (await q.one<{ n: number }>(`select count(*)::int n from products where owner_id = $1 and status in ('active','pending_review') and deleted_at is null`, [p.owner_id]))!.n;
    if (active >= limit) throw forbidden(`وصلت للحد الأقصى من العروض النشطة (${limit}). أرشف عرضاً قديماً أو اشترك في باقة متجر.`);
  }
  const status = s.require_product_review ? "pending_review" : "active";
  await q.exec(`update products set status = $2, published_at = coalesce(published_at, now()), draft_step = 5 where id = $1`, [productId, status]);
  if (status === "active") await matchSavedSearches(q, productId);
  return status;
}

export async function setStatus(q: Q, actor: Actor, productId: string, to: "archived" | "active") {
  const p = await assertCanEdit(q, actor, productId);
  if (to === "archived") {
    if (!["active", "pending_review"].includes(p.status)) throw conflict("لا يمكن أرشفة هذا العرض في حالته الحالية");
    await q.exec(`update products set status = 'archived' where id = $1`, [productId]);
    await expireOffersForProducts(q, [productId], "تمت أرشفة العرض المرتبط");
  } else {
    if (p.status !== "archived") throw conflict("يمكن إعادة تفعيل العروض المؤرشفة فقط");
    await q.exec(`update products set status = 'draft' where id = $1`, [productId]);
    await publish(q, actor, productId);
  }
}

export async function deleteProduct(q: Q, actor: Actor, productId: string) {
  const p = await assertCanEdit(q, actor, productId);
  if (p.status === "reserved") throw conflict("لا يمكن حذف عرض مرتبط بعملية تبادل جارية");
  await q.exec(`update products set deleted_at = now(), status = 'archived' where id = $1`, [productId]);
  await expireOffersForProducts(q, [productId], "تم حذف العرض المرتبط");
}

/** Close pending offers that involve products that are no longer available. */
export async function expireOffersForProducts(q: Q, productIds: string[], reason: string, exceptOfferId?: string) {
  const rows = await q.elevated(() => q.many<{ id: string; from_user_id: string; to_user_id: string }>(
    `update exchange_offers o set status = 'expired', responded_at = now()
      where o.status = 'pending' and ($2::uuid is null or o.id <> $2)
        and (o.product_id = any($1) or exists (select 1 from exchange_offer_items i where i.offer_id = o.id and i.product_id = any($1)))
      returning id, from_user_id, to_user_id`, [productIds, exceptOfferId ?? null]));
  for (const r of rows) {
    await notify(q, [r.from_user_id, r.to_user_id], { type: "offer_expired", title: "انتهى عرض تبادل", body: reason, link: `/offers/${r.id}` });
  }
}

// ───────────────────────── saved ─────────────────────────
export async function toggleSaved(q: Q, actor: Actor, productId: string) {
  const del = await q.exec(`delete from saved_products where user_id = $1 and product_id = $2`, [actor.id, productId]);
  if (del) return false;
  await q.exec(`insert into saved_products(user_id, product_id) select $1, id from products where id = $2 and deleted_at is null`, [actor.id, productId]);
  return true;
}
export async function isSaved(q: Q, userId: string, productId: string) {
  return !!(await q.one(`select 1 from saved_products where user_id = $1 and product_id = $2`, [userId, productId]));
}
export async function listSaved(q: Q, actor: Actor) {
  return q.many<ProductCard>(`select ${CARD_SELECT} ${CARD_FROM} join saved_products s on s.product_id = p.id and s.user_id = $1
    where p.deleted_at is null order by s.created_at desc`, [actor.id]);
}

// ───────────────────────── saved searches ─────────────────────────
export async function saveSearch(q: Q, actor: Actor, name: string, filters: Filters) {
  const n = (await q.one<{ n: number }>(`select count(*)::int n from saved_searches where user_id = $1`, [actor.id]))!.n;
  if (n >= 20) throw invalid("يمكنك حفظ 20 بحثاً كحد أقصى");
  const clean = Object.fromEntries(Object.entries(filters).filter(([k, v]) => v != null && v !== "" && k !== "page"));
  if (!Object.keys(clean).length) throw invalid("حدد كلمة بحث أو فلتراً واحداً على الأقل قبل الحفظ");
  await q.exec(`insert into saved_searches(user_id, name, query) values ($1,$2,$3)`, [actor.id, name.slice(0, 80) || "بحث محفوظ", JSON.stringify(clean)]);
}
export async function listSavedSearches(q: Q, actor: Actor) {
  return q.many<{ id: string; name: string; query: Filters; notify: boolean; created_at: Date }>(
    `select id, name, query, notify, created_at from saved_searches where user_id = $1 order by created_at desc`, [actor.id]);
}
export async function deleteSavedSearch(q: Q, actor: Actor, id: string) {
  await q.exec(`delete from saved_searches where id = $1 and user_id = $2`, [id, actor.id]);
}
export async function toggleSavedSearchNotify(q: Q, actor: Actor, id: string) {
  await q.exec(`update saved_searches set notify = not notify where id = $1 and user_id = $2`, [id, actor.id]);
}

/** When a listing goes live, alert users whose saved searches match it. */
export async function matchSavedSearches(q: Q, productId: string) {
  const searches = await q.elevated(() => q.many<{ id: string; user_id: string; name: string; query: Filters }>(
    `select s.id, s.user_id, s.name, s.query from saved_searches s join products p on p.id = $1
      where s.notify and s.user_id <> p.owner_id`, [productId]));
  for (const s of searches) {
    const r = await searchProducts(q, { ...s.query, page: 1 }, 200).catch(() => null);
    if (r?.items.some((i) => i.id === productId)) {
      await q.elevated(() => q.exec(`update saved_searches set last_notified_at = now() where id = $1`, [s.id]));
      await notify(q, s.user_id, { type: "saved_search_match", title: `عرض جديد يطابق بحثك «${s.name}»`, link: `/products/${productId}` });
    }
  }
}

export async function moderateProduct(q: Q, actor: Actor, productId: string, action: "approve" | "hide" | "restore", note?: string) {
  requirePermission(actor, "products.moderate");
  const p = await q.one<{ owner_id: string; title: string; status: string }>(`select owner_id, title, status from products where id = $1`, [productId]);
  if (!p) throw notFound();
  const to = action === "hide" ? "hidden" : "active";
  await q.exec(`update products set status = $2, moderation_note = $3, published_at = coalesce(published_at, now()) where id = $1`, [productId, to, note ?? null]);
  if (action === "hide") await expireOffersForProducts(q, [productId], "تم إخفاء العرض من قبل الإدارة");
  if (action === "approve") await matchSavedSearches(q, productId);
  await audit(q, actor, `product.${action}`, "product", productId, { note, from: p.status });
  await notify(q, p.owner_id, {
    type: "moderation", link: `/products/${productId}`,
    title: action === "hide" ? `تم إخفاء عرضك «${p.title}»` : `تمت الموافقة على عرضك «${p.title}»`,
    body: note,
  });
}
