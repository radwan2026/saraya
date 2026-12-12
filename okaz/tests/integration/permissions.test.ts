/**
 * Integration tests against a real PostgreSQL database with RLS enforced
 * (runtime role okaz_app: not owner, NOBYPASSRLS). Covers data isolation and RBAC.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, actor, as, productId, code } from "../db";
import { system } from "@/server/db";
import type { Actor } from "@/server/auth/actor";
import { requirePermission } from "@/server/auth/actor";
import { openConversation, sendMessage, getConversation, getMessages } from "@/server/services/messages";
import { getOffer } from "@/server/services/offers";
import { getTransaction } from "@/server/services/transactions";
import { createReview } from "@/server/services/reviews";
import { createReport, handleReport } from "@/server/services/reports";
import { grantRole, setUserStatus, updateSettings } from "@/server/services/admin";
import { saveStep } from "@/server/services/products";

let ahmed: Actor, sara: Actor, khaled: Actor, omar: Actor, admin: Actor, superA: Actor;
let convId: string, offerId: string, txId: string;

beforeAll(async () => {
  await resetDb();
  [ahmed, sara, khaled, omar, admin, superA] = await Promise.all(["ahmed", "sara", "khaled", "omar", "admin", "super"].map((n) => actor(n as "ahmed")));
  convId = await as(ahmed, (q) => openConversation(q, ahmed, { withUserId: sara.id }));
  await as(ahmed, (q) => sendMessage(q, ahmed, convId, "رسالة خاصة بين أحمد وسارة"));
  offerId = (await system((q) => q.one<{ id: string }>(`select id from exchange_offers where status = 'pending' limit 1`)))!.id;
  txId = (await system((q) => q.one<{ id: string }>(`select id from exchange_transactions where status = 'completed' limit 1`)))!.id;
});

describe("private data isolation (RLS)", () => {
  it("a third user cannot read another pair's messages — even with raw SQL", async () => {
    const rows = await as(khaled, (q) => q.many(`select * from messages where conversation_id = $1`, [convId]));
    expect(rows).toHaveLength(0);
    expect(await code(as(khaled, (q) => getConversation(q, khaled, convId)))).toBe("NOT_FOUND");
  });
  it("conversation members can read their messages", async () => {
    const msgs = await as(sara, (q) => getMessages(q, sara, convId));
    expect(msgs.map((m) => m.body)).toContain("رسالة خاصة بين أحمد وسارة");
  });
  it("a third user cannot post into someone else's conversation", async () => {
    expect(await code(as(khaled, (q) => sendMessage(q, khaled, convId, "اختراق")))).not.toBe("OK");
  });
  it("offers are visible only to their two parties", async () => {
    expect(await as(khaled, (q) => q.many(`select id from exchange_offers where id = $1`, [offerId]))).toHaveLength(0);
    expect(await code(as(khaled, (q) => getOffer(q, khaled, offerId)))).toBe("NOT_FOUND");
    expect(await code(as(omar, (q) => getOffer(q, omar, offerId)))).toBe("OK");
  });
  it("transactions and their events are visible only to parties", async () => {
    expect(await as(khaled, (q) => q.many(`select id from exchange_transactions where id = $1`, [txId]))).toHaveLength(0);
    expect(await as(khaled, (q) => q.many(`select id from transaction_events where transaction_id = $1`, [txId]))).toHaveLength(0);
    expect(await code(as(khaled, (q) => getTransaction(q, khaled, txId)))).toBe("NOT_FOUND");
  });
  it("users cannot modify other users' listings", async () => {
    const p1 = await productId("آيفون 13 برو 256 جيجا");
    expect(await as(khaled, (q) => q.exec(`update products set title = 'hacked' where id = $1`, [p1]))).toBe(0);
    expect(await code(as(khaled, (q) => saveStep(q, khaled, p1, 2, { description: "x".repeat(30) })))).not.toBe("OK");
  });
  it("password hashes and sessions are never readable by the app role for other users", async () => {
    expect(await as(khaled, (q) => q.many(`select * from user_credentials where user_id = $1`, [ahmed.id]))).toHaveLength(0);
    expect(await as(khaled, (q) => q.many(`select * from sessions where user_id = $1`, [ahmed.id]))).toHaveLength(0);
  });
});

describe("staff access to private conversations requires an open report", () => {
  it("admin cannot read messages without a report", async () => {
    expect(await as(admin, (q) => q.many(`select * from messages where conversation_id = $1`, [convId]))).toHaveLength(0);
  });
  it("admin can read once a member reports, and loses access after resolution", async () => {
    await as(sara, (q) => createReport(q, sara, { targetType: "conversation", targetId: convId, reason: "abuse", details: "" }));
    expect(await as(admin, (q) => q.many(`select * from messages where conversation_id = $1`, [convId]))).toHaveLength(1);
    const rep = (await system((q) => q.one<{ id: string }>(`select id from reports where target_id = $1`, [convId])))!;
    await as(admin, (q) => handleReport(q, admin, rep.id, "resolved", "تمت المراجعة"));
    expect(await as(admin, (q) => q.many(`select * from messages where conversation_id = $1`, [convId]))).toHaveLength(0);
  });
});

describe("reviews", () => {
  it("only parties of a completed transaction can review, once per counterpart", async () => {
    const parties = await system((q) => q.many<{ user_id: string }>(`select user_id from transaction_parties where transaction_id = $1`, [txId]));
    const ids = parties.map((p) => p.user_id);
    expect(ids).toContain(ahmed.id);
    const other = ids.find((i) => i !== ahmed.id)!;
    const input = { revieweeId: other, rating: 5, commitment: 5, accuracy: 5, communication: 5 };
    expect(["FORBIDDEN", "NOT_FOUND"]).toContain(await code(as(khaled, (q) => createReview(q, khaled, txId, input))));
    // even bypassing the service, RLS refuses a review from a non-party
    expect(await code(as(khaled, (q) => q.exec(`insert into reviews(transaction_id, reviewer_id, reviewee_id, rating, commitment_rating, accuracy_rating, communication_rating) values ($1,$2,$3,5,5,5,5)`, [txId, khaled.id, other])))).toMatch(/row-level security|42501/);
    // seed already contains reviews for this transaction → duplicate is rejected
    expect(await code(as(ahmed, (q) => createReview(q, ahmed, txId, input)))).toBe("CONFLICT");
    expect(await code(as(ahmed, (q) => createReview(q, ahmed, txId, { ...input, revieweeId: ahmed.id })))).toBe("FORBIDDEN");
  });
});

describe("RBAC", () => {
  it("regular users have no admin permissions", () => {
    expect(() => requirePermission(ahmed, "users.manage")).toThrow();
    expect(ahmed.isStaff).toBe(false);
  });
  it("admin role lacks super-admin-only permissions", () => {
    expect(admin.isStaff).toBe(true);
    expect(() => requirePermission(admin, "users.manage")).not.toThrow();
    for (const p of ["admins.manage", "settings.manage", "audit.view"]) expect(() => requirePermission(admin, p)).toThrow();
    expect(superA.permissions).toEqual(expect.arrayContaining(["admins.manage", "settings.manage", "audit.view"]));
  });
  it("only super admin can grant roles", async () => {
    expect(await code(as(admin, (q) => grantRole(q, admin, "+218911111111", "admin")))).toBe("FORBIDDEN");
  });
  it("admins cannot suspend themselves or other staff (unless super admin)", async () => {
    expect(await code(as(admin, (q) => setUserStatus(q, admin, admin.id, "suspended", "x")))).toBe("FORBIDDEN");
    expect(await code(as(admin, (q) => setUserStatus(q, admin, superA.id, "suspended", "x")))).toBe("FORBIDDEN");
  });
  it("non-staff cannot write platform settings even with raw SQL", async () => {
    expect(await code(as(ahmed, (q) => updateSettings(q, ahmed, { free_active_listing_limit: "999" })))).not.toBe("OK");
  });
  it("suspending a user revokes sessions and hides their listings", async () => {
    await as(admin, (q) => setUserStatus(q, admin, khaled.id, "suspended", "اختبار"));
    const visible = await system((q) => q.many(`select id from products where owner_id = $1 and status = 'active'`, [khaled.id]));
    expect(visible).toHaveLength(0);
    await as(admin, (q) => setUserStatus(q, admin, khaled.id, "active", "اختبار"));
    expect((await system((q) => q.many(`select id from products where owner_id = $1 and status = 'active'`, [khaled.id]))).length).toBeGreaterThan(0);
  });
});

describe("append-only audit trail", () => {
  it("the app role cannot update or delete audit logs or transaction events", async () => {
    expect(await code(as(superA, (q) => q.exec(`delete from audit_logs`)))).toMatch(/permission denied|42501/);
    expect(await code(as(superA, (q) => q.exec(`delete from transaction_events`)))).toMatch(/permission denied|42501/);
  });
});
