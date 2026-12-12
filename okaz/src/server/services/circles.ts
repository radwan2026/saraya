import { z } from "zod";
import type { Q } from "../db";
import type { Actor } from "../auth/actor";
import { conflict, forbidden, notFound } from "../errors";
import { getSettings } from "./settings";
import { notify } from "./notifications";
import { createTransaction } from "./transactions";
import { openGroupConversation } from "./messages";
import { directSuggestions, findCircles, type MatchProduct } from "./matching";

/** Load the active market in matching shape. Capped for MVP; move to a background job at scale. */
export async function loadMarket(q: Q, opts: { onlyMultiParty?: boolean; limit?: number } = {}): Promise<MatchProduct[]> {
  const rows = await q.many<{ id: string; owner_id: string; owner_name: string; title: string; description: string; category_id: number | null;
    category_name: string | null; subcategory_id: number | null; estimated_value: string; city_id: number | null; condition: string;
    accepts_direct: boolean; accepts_multi_party: boolean; wanted_description: string | null; wants: { categoryId: number | null; subcategoryId: number | null; keywords: string | null }[] }>(
    `select p.id, p.owner_id, up.display_name as owner_name, p.title, p.description, p.category_id, c.name_ar as category_name, p.subcategory_id,
       p.estimated_value, p.city_id, p.condition, p.accepts_direct, p.accepts_multi_party, p.wanted_description,
       coalesce((select json_agg(json_build_object('categoryId', w.category_id, 'subcategoryId', w.subcategory_id, 'keywords', w.keywords))
          from product_wanted_items w where w.product_id = p.id), '[]') as wants
     from products p join users u on u.id = p.owner_id and u.status = 'active' join user_profiles up on up.user_id = p.owner_id
     left join categories c on c.id = p.category_id
     where p.status = 'active' and p.deleted_at is null ${opts.onlyMultiParty ? "and p.accepts_multi_party" : ""}
     order by p.published_at desc limit $1`, [opts.limit ?? 3000]);
  return rows.map((r) => ({
    id: r.id, ownerId: r.owner_id, ownerName: r.owner_name, title: r.title, description: r.description, categoryId: r.category_id,
    categoryName: r.category_name, subcategoryId: r.subcategory_id, value: Number(r.estimated_value), cityId: r.city_id,
    condition: r.condition, acceptsDirect: r.accepts_direct, acceptsMultiParty: r.accepts_multi_party,
    wantedDescription: r.wanted_description, wants: r.wants,
  }));
}

export async function suggestionsFor(q: Q, actor: Actor, limit = 8) {
  const market = await loadMarket(q);
  const mine = market.filter((p) => p.ownerId === actor.id);
  return directSuggestions(mine, market, limit);
}

/** Listings that satisfy what a given listing wants ("عروض قد تناسب صاحب هذا العرض"). */
export async function matchesForProduct(q: Q, productId: string, limit = 4) {
  const market = await loadMarket(q);
  const p = market.find((m) => m.id === productId);
  if (!p) return [];
  return directSuggestions([p], market, limit);
}

export type ProposalView = {
  id: string; score: number; status: string; group_id: string | null; valid: boolean;
  explanation: { members: { userId: string; userName: string; gives: { id: string; title: string; value: number }; receives: { id: string; title: string; value: number }; reasons: string[]; valueGap: number }[] };
};

/** Recompute circle candidates for the actor and return current suggestions. */
export async function refreshProposals(q: Q, actor: Actor) {
  const market = await loadMarket(q, { onlyMultiParty: true });
  const circles = findCircles(market, actor.id, { maxLen: 4, maxResults: 10 });
  for (const c of circles) {
    const explanation = {
      members: c.members.map((m) => ({
        userId: m.userId, userName: m.userName, reasons: m.reasons, valueGap: m.valueGap,
        gives: { id: m.gives.id, title: m.gives.title, value: m.gives.value },
        receives: { id: m.receives.id, title: m.receives.title, value: m.receives.value },
      })),
    };
    await q.exec(
      `insert into exchange_group_proposals(for_user_id, signature, product_ids, user_ids, score, explanation)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (for_user_id, signature) do update set score = excluded.score, explanation = excluded.explanation
         where exchange_group_proposals.status = 'suggested'`,
      [actor.id, c.signature, c.members.map((m) => m.gives.id), c.members.map((m) => m.userId), c.score, JSON.stringify(explanation)]);
  }
  return listProposals(q, actor);
}

export async function listProposals(q: Q, actor: Actor): Promise<ProposalView[]> {
  return q.many<ProposalView>(
    `select gp.id, gp.score::float as score, gp.status, gp.group_id, gp.explanation,
       not exists (select 1 from unnest(gp.product_ids) pid left join products p on p.id = pid
                   where p.id is null or p.status <> 'active' or p.deleted_at is not null or not p.accepts_multi_party) as valid
     from exchange_group_proposals gp where gp.for_user_id = $1 and gp.status = 'suggested'
     order by valid desc, gp.score desc limit 20`, [actor.id]);
}

export async function dismissProposal(q: Q, actor: Actor, id: string) {
  await q.exec(`update exchange_group_proposals set status = 'dismissed' where id = $1 and for_user_id = $2`, [id, actor.id]);
}

/** Lock the circle's products and verify they are still available, owned as proposed, and open to multi-party exchange. */
async function verifyMembers(q: Q, members: { userId: string; gives: string }[]) {
  const ids = members.map((m) => m.gives);
  // locking other members' products requires trusted context under RLS (callers authorise first)
  const rows = await q.elevated(() => q.many<{ id: string; owner_id: string; status: string; accepts_multi_party: boolean; title: string; estimated_value: string; deleted_at: Date | null }>(
    `select id, owner_id, status, accepts_multi_party, title, estimated_value, deleted_at from products where id = any($1) order by id for update`, [ids]));
  for (const m of members) {
    const p = rows.find((r) => r.id === m.gives);
    if (!p || p.deleted_at || p.owner_id !== m.userId || p.status !== "active" || !p.accepts_multi_party) {
      throw conflict(`العنصر «${p?.title ?? "غير معروف"}» لم يعد متاحاً لهذه الدائرة`);
    }
  }
  return rows;
}

export async function createCircleFromProposal(q: Q, actor: Actor, proposalId: string) {
  const s = await getSettings(q);
  if (s.require_phone_verification && !actor.phoneVerified) throw forbidden("يرجى توثيق رقم هاتفك أولاً");
  const gp = await q.one<{ id: string; status: string; explanation: ProposalView["explanation"]; score: string }>(
    `select id, status, explanation, score from exchange_group_proposals where id = $1 and for_user_id = $2 for update`, [proposalId, actor.id]);
  if (!gp) throw notFound("الاقتراح غير موجود");
  if (gp.status !== "suggested") throw conflict("تم استخدام هذا الاقتراح مسبقاً");
  const members = gp.explanation.members;
  if (!members.some((m) => m.userId === actor.id)) throw forbidden();
  await verifyMembers(q, members.map((m) => ({ userId: m.userId, gives: m.gives.id })));
  // a product may only be in one open circle at a time
  const busy = await q.elevated(() => q.one<{ title: string }>(
    `select p.title from exchange_group_members gm join exchange_groups g on g.id = gm.group_id join products p on p.id = gm.gives_product_id
      where g.status = 'proposed' and g.expires_at > now() and gm.gives_product_id = any($1) limit 1`, [members.map((m) => m.gives.id)]));
  if (busy) throw conflict(`العنصر «${busy.title}» مشارك في دائرة أخرى قيد الموافقة`);

  const groupId = await q.elevated(async () => {
    const g = (await q.one<{ id: string }>(
      `insert into exchange_groups(created_by, score, explanation, expires_at) values ($1,$2,$3, now() + ($4 || ' days')::interval) returning id`,
      [actor.id, gp.score, JSON.stringify(gp.explanation), String(s.circle_expiry_days)]))!;
    for (const [i, m] of members.entries()) {
      await q.exec(`insert into exchange_group_members(group_id, user_id, position, gives_product_id, receives_product_id, status, responded_at)
         values ($1,$2,$3,$4,$5,$6,$7)`,
        [g.id, m.userId, i, m.gives.id, m.receives.id, m.userId === actor.id ? "accepted" : "pending", m.userId === actor.id ? new Date() : null]);
    }
    await q.exec(`update exchange_group_proposals set status = 'converted', group_id = $2 where id = $1`, [proposalId, g.id]);
    return g.id;
  });
  await openGroupConversation(q, actor.id, members.map((m) => m.userId), { groupId });
  await notify(q, members.map((m) => m.userId).filter((u) => u !== actor.id), {
    type: "circle_invite", title: "دعوة للانضمام إلى دائرة عكاظ ⭕", body: `${actor.displayName} يقترح تبادلاً بين ${members.length} أطراف يحصل فيه كل طرف على ما يحتاجه`,
    link: `/circles/${groupId}`,
  });
  return groupId;
}

export type GroupView = {
  id: string; status: string; score: string; expires_at: Date; created_at: Date; created_by: string; transaction_id: string | null; conversation_id: string | null;
  members: { user_id: string; name: string; position: number; status: string; gives_id: string; gives_title: string; gives_value: string; gives_image: string | null;
    receives_id: string; receives_title: string; receives_value: string; receives_from: string }[];
  explanation: ProposalView["explanation"];
};

export async function getGroup(q: Q, actor: Actor, id: string): Promise<GroupView> {
  if (!z.string().uuid().safeParse(id).success) throw notFound("الدائرة غير موجودة");
  await expireGroups(q);
  const g = await q.one<GroupView>(
    `select g.*, (select t.id from exchange_transactions t where t.group_id = g.id) as transaction_id,
       (select c.id from conversations c where c.group_id = g.id limit 1) as conversation_id,
       coalesce((select json_agg(json_build_object('user_id', m.user_id, 'name', up.display_name, 'position', m.position, 'status', m.status,
          'gives_id', gp.id, 'gives_title', gp.title, 'gives_value', gp.estimated_value,
          'gives_image', (select url from product_images i where i.product_id = gp.id order by sort limit 1),
          'receives_id', rp.id, 'receives_title', rp.title, 'receives_value', rp.estimated_value,
          'receives_from', (select up2.display_name from user_profiles up2 where up2.user_id = rp.owner_id)) order by m.position)
         from exchange_group_members m join user_profiles up on up.user_id = m.user_id
         join products gp on gp.id = m.gives_product_id join products rp on rp.id = m.receives_product_id
         where m.group_id = g.id), '[]') as members
     from exchange_groups g where g.id = $1`, [id]);
  if (!g || (!g.members.some((m) => m.user_id === actor.id) && !actor.isStaff)) throw notFound("الدائرة غير موجودة");
  return g;
}

export async function listGroups(q: Q, actor: Actor) {
  await expireGroups(q);
  return q.many<{ id: string; status: string; created_at: Date; size: number; my_status: string; titles: string[] }>(
    `select g.id, g.status, g.created_at, m.status as my_status,
       (select count(*) from exchange_group_members x where x.group_id = g.id)::int as size,
       array(select p.title from exchange_group_members x join products p on p.id = x.gives_product_id where x.group_id = g.id order by x.position) as titles
     from exchange_groups g join exchange_group_members m on m.group_id = g.id and m.user_id = $1 order by g.created_at desc limit 50`, [actor.id]);
}

export async function expireGroups(q: Q) {
  await q.elevated(() => q.exec(`update exchange_groups set status = 'expired' where status = 'proposed' and expires_at <= now()`));
}

export async function respondToCircle(q: Q, actor: Actor, groupId: string, accept: boolean) {
  await expireGroups(q);
  const g = await q.one<{ id: string; status: string }>(`select id, status from exchange_groups where id = $1 for update`, [groupId]);
  if (!g) throw notFound("الدائرة غير موجودة");
  const members = await q.many<{ user_id: string; status: string; gives_product_id: string; receives_product_id: string }>(
    `select user_id, status, gives_product_id, receives_product_id from exchange_group_members where group_id = $1 order by position`, [groupId]);
  const me = members.find((m) => m.user_id === actor.id);
  if (!me) throw forbidden("لست طرفاً في هذه الدائرة");
  if (g.status !== "proposed") throw conflict("لم تعد هذه الدائرة بانتظار الموافقة");
  if (me.status !== "pending") throw conflict("سجلت ردك مسبقاً");
  const others = members.filter((m) => m.user_id !== actor.id).map((m) => m.user_id);

  if (!accept) {
    await q.exec(`update exchange_group_members set status = 'rejected', responded_at = now() where group_id = $1 and user_id = $2`, [groupId, actor.id]);
    await q.exec(`update exchange_groups set status = 'rejected' where id = $1`, [groupId]);
    await notify(q, others, { type: "circle_rejected", title: "اعتذر أحد الأطراف عن دائرة عكاظ", body: `${actor.displayName} رفض المشاركة، لذلك أُلغيت الدائرة`, link: `/circles/${groupId}` });
    return { status: "rejected" };
  }
  if (members.filter((m) => m.user_id !== actor.id).some((m) => m.status !== "accepted")) {
    await verifyMembers(q, [{ userId: actor.id, gives: me.gives_product_id }]);
    await q.exec(`update exchange_group_members set status = 'accepted', responded_at = now() where group_id = $1 and user_id = $2`, [groupId, actor.id]);
    await notify(q, others, { type: "circle_progress", title: `${actor.displayName} وافق على دائرة عكاظ`, link: `/circles/${groupId}` });
    return { status: "proposed" };
  }
  // Last approval: every member agreed — create a single transaction linking all parties.
  const rows = await verifyMembers(q, members.map((m) => ({ userId: m.user_id, gives: m.gives_product_id })));
  await q.exec(`update exchange_group_members set status = 'accepted', responded_at = now() where group_id = $1 and user_id = $2`, [groupId, actor.id]);
  await q.exec(`update exchange_groups set status = 'accepted' where id = $1`, [groupId]);
  const ownerOf = new Map(members.map((m) => [m.gives_product_id, m.user_id]));
  const txId = await createTransaction(q, actor, {
    groupId,
    parties: members.map((m) => m.user_id),
    items: members.map((m) => {
      const p = rows.find((r) => r.id === m.receives_product_id)!;
      return { productId: p.id, title: p.title, value: Number(p.estimated_value), from: ownerOf.get(p.id)!, to: m.user_id };
    }),
    cash: { amount: 0, direction: "none", payer: null },
    agreement: { circle: true, note: "أي فرق قيمة في الدائرة اتفاق اختياري مباشر بين الأطراف ولا تنفذه المنصة" },
  });
  await q.elevated(() => q.exec(`update conversations set transaction_id = $2 where group_id = $1`, [groupId, txId]));
  return { status: "accepted", transactionId: txId };
}

export async function cancelCircle(q: Q, actor: Actor, groupId: string) {
  const g = await q.one<{ status: string }>(`select status from exchange_groups where id = $1 for update`, [groupId]);
  const members = await q.many<{ user_id: string }>(`select user_id from exchange_group_members where group_id = $1`, [groupId]);
  if (!g || !members.some((m) => m.user_id === actor.id)) throw notFound("الدائرة غير موجودة");
  if (g.status !== "proposed") throw conflict("لا يمكن إلغاء الدائرة بعد اعتمادها. استخدم صفحة العملية للإلغاء.");
  await q.exec(`update exchange_groups set status = 'cancelled' where id = $1`, [groupId]);
  await notify(q, members.map((m) => m.user_id).filter((u) => u !== actor.id), { type: "circle_cancelled", title: "تم إلغاء اقتراح دائرة عكاظ", body: `ألغاها ${actor.displayName}`, link: `/circles/${groupId}` });
}
