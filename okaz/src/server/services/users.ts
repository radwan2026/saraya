import { z } from "zod";
import type { Q } from "../db";
import { notFound } from "../errors";

export type PublicProfile = {
  id: string; display_name: string; bio: string | null; avatar_url: string | null; account_type: string; created_at: Date;
  phone_verified: boolean; is_demo: boolean; city_name: string | null; avg_rating: string; review_count: number; completed_count: number;
  phone: string | null; business: { name: string; slug: string; verified: boolean } | null; status: string;
};

export async function getPublicProfile(q: Q, id: string): Promise<PublicProfile> {
  if (!z.string().uuid().safeParse(id).success) throw notFound("المستخدم غير موجود");
  const u = await q.one<PublicProfile>(
    `select u.id, p.display_name, p.bio, p.avatar_url, u.account_type, u.created_at, u.status, (u.phone_verified_at is not null) as phone_verified,
       u.is_demo, c.name_ar as city_name, t.avg_rating, t.review_count, t.completed_count,
       case when p.show_phone then u.phone end as phone,
       (select json_build_object('name', b.name, 'slug', b.slug, 'verified', b.verification_status = 'verified')
          from business_profiles b where b.owner_id = u.id and b.deleted_at is null limit 1) as business
     from users u join user_profiles p on p.user_id = u.id join user_trust t on t.user_id = u.id
     left join cities c on c.id = p.city_id where u.id = $1 and u.deleted_at is null`, [id]);
  if (!u || u.status === "banned") throw notFound("المستخدم غير موجود");
  return u;
}

export async function getOwnProfile(q: Q, id: string) {
  return (await q.one<{ display_name: string; bio: string | null; avatar_url: string | null; city_id: number | null; district_id: number | null;
    show_phone: boolean; phone: string; account_type: string; phone_verified_at: Date | null; created_at: Date }>(
    `select p.display_name, p.bio, p.avatar_url, p.city_id, p.district_id, p.show_phone, u.phone, u.account_type, u.phone_verified_at, u.created_at
       from users u join user_profiles p on p.user_id = u.id where u.id = $1`, [id]))!;
}
