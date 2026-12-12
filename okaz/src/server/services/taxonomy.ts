import type { Q } from "../db";

export type Category = { id: number; slug: string; name_ar: string; icon: string; is_service: boolean; subcategories: { id: number; slug: string; name_ar: string }[] };
export type City = { id: number; slug: string; name_ar: string; districts: { id: number; name_ar: string }[] };

export async function listCategories(q: Q, includeInactive = false): Promise<Category[]> {
  return q.many<Category>(
    `select c.id, c.slug, c.name_ar, c.name_en, c.icon, c.is_service, c.is_active, c.sort,
       coalesce((select json_agg(json_build_object('id', s.id, 'slug', s.slug, 'name_ar', s.name_ar, 'is_active', s.is_active) order by s.sort, s.id)
                 from subcategories s where s.category_id = c.id and ($1 or s.is_active)), '[]') as subcategories
       from categories c where $1 or c.is_active order by c.sort, c.id`,
    [includeInactive],
  );
}

export async function listCities(q: Q, includeInactive = false): Promise<City[]> {
  return q.many<City>(
    `select c.id, c.slug, c.name_ar, c.name_en, c.is_active, c.sort,
       coalesce((select json_agg(json_build_object('id', d.id, 'name_ar', d.name_ar, 'is_active', d.is_active) order by d.name_ar)
                 from districts d where d.city_id = c.id and ($1 or d.is_active)), '[]') as districts
       from cities c where $1 or c.is_active order by c.sort, c.id`,
    [includeInactive],
  );
}
