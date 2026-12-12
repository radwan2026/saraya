/** End-to-end business flows through the service layer on a real database. */
import { describe, it, expect, beforeAll } from "vitest";
import { resetDb, actor, as, productId, code } from "../db";
import { system } from "@/server/db";
import type { Actor } from "@/server/auth/actor";
import { createOffer, respondToOffer, counterOffer, getOffer } from "@/server/services/offers";
import { proposeSchedule, agreeSchedule, confirmDelivery, getTransaction, disputeTransaction, resolveDispute } from "@/server/services/transactions";
import { refreshProposals, listProposals, createCircleFromProposal, respondToCircle, getGroup } from "@/server/services/circles";
import { createReview } from "@/server/services/reviews";
import { requestFeatured, confirmPayment } from "@/server/services/monetization";

let ahmed: Actor, sara: Actor, khaled: Actor, merchant: Actor, omar: Actor, huda: Actor, admin: Actor;
const future = () => new Date(Date.now() + 2 * 86400_000).toISOString();

beforeAll(async () => {
  await resetDb();
  [ahmed, sara, khaled, merchant, omar, huda, admin] = await Promise.all(["ahmed", "sara", "khaled", "merchant", "omar", "huda", "admin"].map((n) => actor(n as "ahmed")));
});

describe("دائرة عكاظ — multi-party circle", () => {
  let groupId: string;
  it("detects the seeded 3-party circle for ahmed", async () => {
    await as(ahmed, (q) => refreshProposals(q, ahmed));
    const props = await as(ahmed, (q) => listProposals(q, ahmed));
    const p = props.find((x) => new Set(x.explanation.members.map((m) => m.userId)).size === 3 && x.explanation.members.some((m) => m.userId === merchant.id) && x.explanation.members.some((m) => m.userId === khaled.id));
    expect(p).toBeTruthy();
    groupId = await as(ahmed, (q) => createCircleFromProposal(q, ahmed, p!.id));
  });
  it("is not executed until every member accepts", async () => {
    const r1 = await as(merchant, (q) => respondToCircle(q, merchant, groupId, true));
    expect(r1.status).toBe("proposed");
    expect((await as(ahmed, (q) => getGroup(q, ahmed, groupId))).status).toBe("proposed");
    expect(await system((q) => q.many(`select id from exchange_transactions where group_id = $1`, [groupId]))).toHaveLength(0);
    // an outsider cannot respond
    expect(await code(as(sara, (q) => respondToCircle(q, sara, groupId, true)))).not.toBe("OK");
    const r2 = await as(khaled, (q) => respondToCircle(q, khaled, groupId, true));
    expect(r2.status).toBe("accepted");
    const t = await as(ahmed, (q) => getTransaction(q, ahmed, r2.transactionId!));
    expect(t.parties).toHaveLength(3);
    expect(t.items).toHaveLength(3);
  });
});

describe("direct exchange with counter-offer → transaction → completion", () => {
  let offerId: string, counterId: string, txId: string;
  it("creates an offer and the recipient counters", async () => {
    const coffee = await productId("ماكينة قهوة ديلونجي أوتوماتيك"); // sara
    const desk = await productId("مكتب خشبي مع كرسي طبي"); // omar
    offerId = await as(omar, (q) => createOffer(q, omar, { requestedProductIds: [coffee], offeredProductIds: [desk], cashDifference: 0, cashDirection: "none", message: "مكتبي مقابل الماكينة" }));
    expect(await code(as(omar, (q) => respondToOffer(q, omar, offerId, "accept")))).not.toBe("OK"); // sender can't accept own offer
    counterId = await as(sara, (q) => counterOffer(q, sara, offerId, { requestedProductIds: [desk], offeredProductIds: [coffee], cashDifference: 200, cashDirection: "offerer_pays", message: "مع 200 دينار فرق" }));
    expect((await as(sara, (q) => getOffer(q, sara, offerId))).status).toBe("countered");
  });
  it("accepting creates a transaction and reserves the products", async () => {
    const r = await as(omar, (q) => respondToOffer(q, omar, counterId, "accept"));
    txId = (r as { transactionId: string }).transactionId;
    expect(txId).toBeTruthy();
    const t = await as(sara, (q) => getTransaction(q, sara, txId));
    expect(t.status).toBe("accepted");
    const st = await system((q) => q.many<{ status: string }>(`select p.status from transaction_items ti join products p on p.id = ti.product_id where ti.transaction_id = $1`, [txId]));
    expect(st.every((s) => s.status === "reserved")).toBe(true);
  });
  it("cannot review before completion", async () => {
    expect(await code(as(sara, (q) => createReview(q, sara, txId, { revieweeId: omar.id, rating: 5, commitment: 5, accuracy: 5, communication: 5 })))).toBe("CONFLICT");
  });
  it("schedule needs both parties; completion needs both confirmations", async () => {
    await as(sara, (q) => proposeSchedule(q, sara, txId, { meetingAt: future(), meetingPlace: "مقهى في حي الأندلس" }));
    expect((await as(sara, (q) => getTransaction(q, sara, txId))).status).toBe("accepted");
    await as(omar, (q) => agreeSchedule(q, omar, txId));
    expect((await as(sara, (q) => getTransaction(q, sara, txId))).status).toBe("scheduled");
    await as(sara, (q) => confirmDelivery(q, sara, txId));
    expect((await as(sara, (q) => getTransaction(q, sara, txId))).status).toBe("inspection");
    expect(await code(as(sara, (q) => confirmDelivery(q, sara, txId)))).toBe("CONFLICT");
    await as(omar, (q) => confirmDelivery(q, omar, txId));
    const t = await as(sara, (q) => getTransaction(q, sara, txId));
    expect(t.status).toBe("completed");
    expect(t.events.map((e) => e.type)).toEqual(expect.arrayContaining(["schedule_proposed", "schedule_agreed", "delivery_confirmed"]));
  });
  it("now both parties can review each other", async () => {
    expect(await code(as(sara, (q) => createReview(q, sara, txId, { revieweeId: omar.id, rating: 5, commitment: 5, accuracy: 4, communication: 5 })))).toBe("OK");
  });
});

describe("disputes", () => {
  it("only staff with transactions.manage can resolve", async () => {
    const tires = await productId("4 إطارات ميشلان مقاس 17"); // ahmed
    const kids = await productId("غرفة نوم أطفال كاملة"); // huda
    const oid = await as(huda, (q) => createOffer(q, huda, { requestedProductIds: [tires], offeredProductIds: [kids], cashDifference: 0, cashDirection: "none" }));
    const { transactionId } = (await as(ahmed, (q) => respondToOffer(q, ahmed, oid, "accept"))) as { transactionId: string };
    await as(huda, (q) => disputeTransaction(q, huda, transactionId, "الطرف الآخر لم يحضر في الموعد"));
    expect(await code(as(ahmed, (q) => resolveDispute(q, ahmed, transactionId, "completed", "x")))).toBe("FORBIDDEN");
    await as(admin, (q) => resolveDispute(q, admin, transactionId, "cancelled", "إلغاء بعد المراجعة"));
    expect((await as(huda, (q) => getTransaction(q, huda, transactionId))).status).toBe("cancelled");
  });
});

describe("manual payments (no electronic processing)", () => {
  it("featuring a listing creates a pending, non-electronic payment activated only by staff", async () => {
    const p = await productId("صيانة وتركيب مكيفات سبليت"); // khaled
    const payId = await as(khaled, (q) => requestFeatured(q, khaled, p, "featured_week"));
    const pay = (await system((q) => q.one<{ status: string; amount: string; is_electronically_processed: boolean }>(`select * from payments where id = $1`, [payId])))!;
    expect(pay).toMatchObject({ status: "pending", is_electronically_processed: false });
    expect(Number(pay.amount)).toBe(10);
    expect(await code(as(khaled, (q) => confirmPayment(q, khaled, payId, { method: "cash" })))).not.toBe("OK");
    expect(await as(khaled, (q) => q.exec(`update payments set status = 'confirmed' where id = $1`, [payId]))).toBe(0);
    await as(admin, (q) => confirmPayment(q, admin, payId, { method: "cash", providerRef: "R-1" }));
    const prod = (await system((q) => q.one<{ featured_until: Date | null }>(`select featured_until from products where id = $1`, [p])))!;
    expect(prod.featured_until && new Date(prod.featured_until) > new Date()).toBe(true);
  });
});
