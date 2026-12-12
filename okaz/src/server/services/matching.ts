/**
 * Explainable matching engine (pure functions, no I/O).
 *
 * The NEED is the foundation: a candidate only matches if it satisfies something the
 * other side explicitly wants (category / sub-category / keywords). Location, value
 * proximity and condition only adjust the score — price similarity alone never matches.
 *
 * Every score carries human-readable Arabic reasons so users see *why* it was suggested.
 * Designed so an ML ranker can later replace `scorePair` without changing callers.
 */
export type Want = { categoryId?: number | null; subcategoryId?: number | null; keywords?: string | null };
export type MatchProduct = {
  id: string; ownerId: string; ownerName?: string; title: string; description?: string;
  categoryId: number | null; categoryName?: string | null; subcategoryId: number | null;
  value: number; cityId: number | null; condition?: string;
  acceptsDirect: boolean; acceptsMultiParty: boolean;
  wants: Want[]; wantedDescription?: string | null;
};
export type Scored = { score: number; reasons: string[] };

const STOP = new Set(["the", "and", "for", "with", "مع", "على", "الى", "إلى", "من", "في", "او", "أو", "عن", "اي", "أي", "جديد", "مستعمل", "حاله", "حالة", "شي", "شيء", "بحاله", "ممتازه", "ممتازة", "اريد", "أريد", "ابحث", "مقابل", "تبادل"]);

export function normalizeAr(t: string): string {
  return t.toLowerCase()
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[ً-ْـ]/g, "");
}

export function tokenize(t: string | null | undefined): Set<string> {
  if (!t) return new Set();
  const out = new Set<string>();
  for (let w of normalizeAr(t).split(/[^\p{L}\p{N}]+/u)) {
    if (w.startsWith("ال") && w.length > 4) w = w.slice(2); // strip definite article
    if (w.length >= 3 && !STOP.has(w)) out.add(w);
  }
  return out;
}

/** Does `candidate` satisfy what `wanter` wants? null = no need-match. */
export function needMatch(wanter: MatchProduct, candidate: MatchProduct): Scored | null {
  if (wanter.ownerId === candidate.ownerId) return null; // never match a user with themselves
  let score = 0;
  const reasons: string[] = [];
  const catHit = wanter.wants.find((w) => w.categoryId && w.categoryId === candidate.categoryId);
  if (catHit) {
    score += 50;
    if (catHit.subcategoryId && catHit.subcategoryId === candidate.subcategoryId) { score += 15; reasons.push(`يطابق التصنيف الفرعي المطلوب`); }
    reasons.push(`يطابق التصنيف المطلوب${candidate.categoryName ? `: ${candidate.categoryName}` : ""}`);
  }
  const wantTokens = new Set<string>();
  for (const w of wanter.wants) for (const t of tokenize(w.keywords)) wantTokens.add(t);
  for (const t of tokenize(wanter.wantedDescription)) wantTokens.add(t);
  const candTokens = tokenize(`${candidate.title} ${candidate.description ?? ""}`);
  const hits = [...wantTokens].filter((t) => candTokens.has(t) || [...candTokens].some((c) => c.length >= 4 && t.length >= 4 && (c.startsWith(t) || t.startsWith(c))));
  if (hits.length) {
    score += Math.min(36, hits.length * 12);
    reasons.push(`كلمات مطابقة لما يبحث عنه: ${hits.slice(0, 3).join("، ")}`);
  }
  if (!catHit && !hits.length) return null;
  return { score, reasons };
}

/** Secondary compatibility signals (never sufficient on their own). */
export function compatibility(a: MatchProduct, b: MatchProduct): Scored {
  let score = 0;
  const reasons: string[] = [];
  if (a.cityId && a.cityId === b.cityId) { score += 10; reasons.push("في نفس المدينة"); }
  const hi = Math.max(a.value, b.value), lo = Math.min(a.value, b.value);
  if (hi > 0) {
    const ratio = lo / hi;
    score += Math.round(15 * ratio);
    if (ratio >= 0.8) reasons.push("القيم التقديرية متقاربة");
    else if (ratio < 0.5) reasons.push("فرق كبير في القيمة التقديرية");
  }
  if (b.condition === "new" || b.condition === "like_new") score += 3;
  return { score, reasons };
}

export type DirectSuggestion = { mine: MatchProduct; theirs: MatchProduct; score: number; mutual: boolean; reasons: string[] };

/** "قد يناسبك هذا العرض": listings that satisfy what my listings want; mutual matches rank first. */
export function directSuggestions(mine: MatchProduct[], market: MatchProduct[], limit = 12): DirectSuggestion[] {
  const out = new Map<string, DirectSuggestion>();
  for (const x of mine) {
    for (const y of market) {
      if (y.ownerId === x.ownerId || !y.acceptsDirect) continue;
      const need = needMatch(x, y);
      if (!need) continue;
      const back = needMatch(y, x);
      const comp = compatibility(x, y);
      const score = Math.min(100, need.score + comp.score + (back ? 25 : 0));
      const reasons = [...need.reasons, ...(back ? ["صاحبه يبحث عما تملكه — تبادل مباشر مثالي"] : []), ...comp.reasons];
      const prev = out.get(y.id);
      if (!prev || prev.score < score) out.set(y.id, { mine: x, theirs: y, score, mutual: !!back, reasons });
    }
  }
  return [...out.values()].sort((a, b) => Number(b.mutual) - Number(a.mutual) || b.score - a.score).slice(0, limit);
}

export type CircleMember = {
  userId: string; userName?: string; gives: MatchProduct; receives: MatchProduct; reasons: string[];
  /** positive: member receives more value than they give (informational only — never charged by the platform) */
  valueGap: number;
};
export type Circle = { signature: string; members: CircleMember[]; score: number };

/**
 * Finds exchange cycles of 3..maxLen distinct owners that include `forOwner`.
 * Edge X→Y means "owner(X) wants Y". A cycle X0→X1→…→Xk→X0 means each owner
 * gives their item to the previous owner and receives the next item.
 */
export function findCircles(products: MatchProduct[], forOwner: string, opts: { maxLen?: number; maxResults?: number; fanout?: number } = {}): Circle[] {
  const maxLen = opts.maxLen ?? 4, maxResults = opts.maxResults ?? 10, fanout = opts.fanout ?? 15;
  const pool = products.filter((p) => p.acceptsMultiParty);
  const edges = new Map<string, { to: MatchProduct; s: Scored }[]>();
  for (const x of pool) {
    const list: { to: MatchProduct; s: Scored }[] = [];
    for (const y of pool) {
      if (x.ownerId === y.ownerId) continue;
      const s = needMatch(x, y);
      if (s) list.push({ to: y, s: { score: s.score + compatibility(x, y).score, reasons: [...s.reasons, ...compatibility(x, y).reasons] } });
    }
    list.sort((a, b) => b.s.score - a.s.score);
    edges.set(x.id, list.slice(0, fanout));
  }
  const found = new Map<string, Circle>();
  const starts = pool.filter((p) => p.ownerId === forOwner);
  for (const start of starts) {
    const path: { p: MatchProduct; s?: Scored }[] = [{ p: start }];
    const owners = new Set([start.ownerId]);
    const dfs = () => {
      if (found.size >= maxResults * 4) return;
      const last = path[path.length - 1].p;
      for (const e of edges.get(last.id) ?? []) {
        if (e.to.id === start.id) {
          if (path.length >= 3) record(path, e.s);
          continue;
        }
        if (owners.has(e.to.ownerId) || path.length >= maxLen) continue;
        path.push({ p: e.to, s: e.s }); owners.add(e.to.ownerId);
        dfs();
        path.pop(); owners.delete(e.to.ownerId);
      }
    };
    const record = (p: { p: MatchProduct; s?: Scored }[], closing: Scored) => {
      const sig = p.map((n) => n.p.id).sort().join(",");
      const members: CircleMember[] = p.map((n, i) => {
        const next = p[(i + 1) % p.length];
        const edge = i + 1 < p.length ? next.s! : closing;
        return {
          userId: n.p.ownerId, userName: n.p.ownerName, gives: n.p, receives: next.p,
          reasons: edge.reasons, valueGap: Math.round(next.p.value - n.p.value),
        };
      });
      const edgeScores = [...p.slice(1).map((n) => n.s!.score), closing.score];
      const score = Math.round((edgeScores.reduce((a, b) => a + b, 0) / edgeScores.length) * (1 - 0.05 * (p.length - 3)));
      const prev = found.get(sig);
      if (!prev || prev.score < score) found.set(sig, { signature: sig, members, score: Math.min(100, score) });
    };
    dfs();
  }
  return [...found.values()].sort((a, b) => b.score - a.score || a.members.length - b.members.length).slice(0, maxResults);
}
