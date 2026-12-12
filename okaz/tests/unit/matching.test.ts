import { describe, it, expect } from "vitest";
import { normalizeAr, tokenize, needMatch, compatibility, directSuggestions, findCircles, type MatchProduct } from "@/server/services/matching";

const P = (o: Partial<MatchProduct> & { id: string; ownerId: string }): MatchProduct => ({
  title: o.id, categoryId: null, subcategoryId: null, value: 1000, cityId: 1, acceptsDirect: true, acceptsMultiParty: true, wants: [], ...o,
});

describe("Arabic normalisation", () => {
  it("unifies alef/taa marbuta/yaa forms and strips diacritics", () => {
    expect(normalizeAr("أحمد إسلام آمنة")).toBe("احمد اسلام امنه");
    expect(normalizeAr("مُسْتَشْفَى")).toBe("مستشفي");
  });
  it("tokenises, strips the definite article and stop words", () => {
    const t = tokenize("أريد الثلاجة مع غسالة");
    expect(t.has("ثلاجه")).toBe(true);
    expect(t.has("غساله")).toBe(true);
    expect(t.has("مع")).toBe(false);
  });
});

describe("needMatch — the need is the foundation", () => {
  const fridge = P({ id: "fridge", ownerId: "k", categoryId: 3, subcategoryId: 31, title: "ثلاجة سامسونج" });
  it("matches on wanted category", () => {
    const r = needMatch(P({ id: "phone", ownerId: "a", wants: [{ categoryId: 3 }] }), fridge);
    expect(r?.score).toBeGreaterThanOrEqual(50);
  });
  it("adds a bonus for the exact sub-category", () => {
    const a = needMatch(P({ id: "x", ownerId: "a", wants: [{ categoryId: 3 }] }), fridge)!;
    const b = needMatch(P({ id: "x", ownerId: "a", wants: [{ categoryId: 3, subcategoryId: 31 }] }), fridge)!;
    expect(b.score).toBeGreaterThan(a.score);
  });
  it("matches on keywords even without a category", () => {
    expect(needMatch(P({ id: "x", ownerId: "a", wants: [{ keywords: "ثلاجه" }] }), fridge)).not.toBeNull();
  });
  it("never matches on price similarity alone", () => {
    expect(needMatch(P({ id: "x", ownerId: "a", value: 2900, wants: [{ categoryId: 9 }] }), P({ id: "y", ownerId: "b", value: 2900, categoryId: 3 }))).toBeNull();
  });
  it("does not match a user's own item", () => {
    expect(needMatch(P({ id: "x", ownerId: "a", wants: [{ categoryId: 3 }] }), { ...fridge, ownerId: "a" })).toBeNull();
  });
});

describe("compatibility", () => {
  it("prefers same city and close values", () => {
    const a = P({ id: "a", ownerId: "1", value: 1000, cityId: 1 });
    const near = compatibility(a, P({ id: "b", ownerId: "2", value: 1050, cityId: 1 }));
    const far = compatibility(a, P({ id: "c", ownerId: "2", value: 5000, cityId: 2 }));
    expect(near.score).toBeGreaterThan(far.score);
    expect(near.reasons.length).toBeGreaterThan(0);
  });
});

describe("directSuggestions", () => {
  it("ranks mutual matches first", () => {
    const mine = [P({ id: "m", ownerId: "me", categoryId: 1, wants: [{ categoryId: 2 }] })];
    const market = [
      P({ id: "oneWay", ownerId: "x", categoryId: 2, wants: [{ categoryId: 9 }] }),
      P({ id: "mutual", ownerId: "y", categoryId: 2, wants: [{ categoryId: 1 }] }),
    ];
    const s = directSuggestions(mine, market);
    expect(s[0].theirs.id).toBe("mutual");
    expect(s[0].mutual).toBe(true);
  });
});

describe("findCircles (دائرة عكاظ)", () => {
  // A has phone, wants sofa; B has sofa, wants fridge; C has fridge, wants phone → 3-cycle
  const phone = P({ id: "phone", ownerId: "A", categoryId: 1, wants: [{ categoryId: 2 }] });
  const sofa = P({ id: "sofa", ownerId: "B", categoryId: 2, wants: [{ categoryId: 3 }] });
  const fridge = P({ id: "fridge", ownerId: "C", categoryId: 3, wants: [{ categoryId: 1 }] });

  it("finds a 3-party cycle where everyone gets what they want", () => {
    const c = findCircles([phone, sofa, fridge], "A");
    expect(c).toHaveLength(1);
    expect(new Set(c[0].members.map((m) => m.userId))).toEqual(new Set(["A", "B", "C"]));
    for (const m of c[0].members) expect(m.gives.ownerId).toBe(m.userId);
  });
  it("requires distinct owners and opt-in to multi-party", () => {
    expect(findCircles([phone, { ...sofa, acceptsMultiParty: false }, fridge], "A")).toHaveLength(0);
    expect(findCircles([phone, { ...sofa, ownerId: "A" }, fridge], "A")).toHaveLength(0);
  });
  it("finds 4-party cycles and deduplicates rotations", () => {
    const d1 = P({ id: "d1", ownerId: "A", categoryId: 1, wants: [{ categoryId: 2 }] });
    const d2 = P({ id: "d2", ownerId: "B", categoryId: 2, wants: [{ categoryId: 3 }] });
    const d3 = P({ id: "d3", ownerId: "C", categoryId: 3, wants: [{ categoryId: 4 }] });
    const d4 = P({ id: "d4", ownerId: "D", categoryId: 4, wants: [{ categoryId: 1 }] });
    const c = findCircles([d1, d2, d3, d4], "A");
    expect(c).toHaveLength(1);
    expect(c[0].members).toHaveLength(4);
  });
});
