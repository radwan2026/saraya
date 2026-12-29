// المنطق الخالص: نص ← حروف إشارية ← خط زمني. بلا DOM كي يُختبر في Node.

export const LETTERS = {
  'ا': 'alef', 'ب': 'beh', 'ت': 'teh', 'ث': 'theh', 'ج': 'jeem', 'ح': 'hah', 'خ': 'khah', 'د': 'dal',
  'ذ': 'thal', 'ر': 'reh', 'ز': 'zain', 'س': 'seen', 'ش': 'sheen', 'ص': 'sad', 'ض': 'dad', 'ط': 'tah',
  'ظ': 'zah', 'ع': 'ain', 'غ': 'ghain', 'ف': 'feh', 'ق': 'qaf', 'ك': 'kaf', 'ل': 'lam', 'م': 'meem',
  'ن': 'noon', 'ه': 'heh', 'و': 'waw', 'ي': 'yeh', 'ة': 'tehmarbuta', 'لا': 'lamalef',
};
// أشكال لا توجد لها صورة مستقلة في اللوحة، فتُعرض بأقرب حرف.
const SAME = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ء': 'ا', 'ؤ': 'و', 'ئ': 'ي', 'ى': 'ي', 'ی': 'ي', 'ک': 'ك' };

export const clean = (s) => s.normalize('NFKC').replace(/[\u0610-\u061a\u064b-\u065f\u0670\u0640\u200c-\u200f]/g, '');
export const wordKey = (s) => [...clean(s)].map((c) => ('أإآٱ'.includes(c) ? 'ا' : c)).join('').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();

const ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
export function numberWords(n) {
  if (n <= 12) return ONES[n];
  if (n < 20) return `${ONES[n - 10]} عشر`;
  if (n < 100) return (n % 10 ? `${ONES[n % 10]} و` : '') + TENS[Math.floor(n / 10)];
  if (n < 1000) return HUNDREDS[Math.floor(n / 100)] + (n % 100 ? ` و${numberWords(n % 100)}` : '');
  const k = Math.floor(n / 1000), r = n % 1000;
  const head = k === 1 ? 'ألف' : k === 2 ? 'ألفان' : k <= 10 ? `${ONES[k]} آلاف` : `${numberWords(k)} ألف`;
  return head + (r ? ` و${numberWords(r)}` : '');
}

export function spell(word) {
  const chars = [...clean(word)].map((c) => ({ ch: c, base: SAME[c] || c }));
  const out = [], skipped = [];
  for (let i = 0; i < chars.length; i++) {
    const { ch, base } = chars[i], next = chars[i + 1];
    if (base === 'ل' && next && 'اأإآ'.includes(next.ch)) { out.push({ ch: ch + next.ch, sign: 'lamalef' }); i++; }
    else if (LETTERS[base]) out.push({ ch, sign: LETTERS[base] });
    else if (/[\p{L}\p{N}]/u.test(ch)) skipped.push(ch);
  }
  return { letters: out, skipped };
}

const digits = (s) => s.replace(/[٠-٩۰-۹]/g, (d) => d.charCodeAt(0) & 15);

/** يجد الكلمة في القاموس ولو اتصلت بها و ف ب ك ل ال: «وبالصبر» ← «الصبر» أو «صبر». */
export function lookup(word, dict) {
  const key = wordKey(word);
  if (dict.has(key)) return key;
  if (dict.known?.has(key)) return null;
  const m = key.match(/^([وف]?)([بكل]?)(.*)$/), tries = [];
  const cut = (n) => { const rest = key.slice(n); if (n) tries.push(rest); if (rest.startsWith('لل')) tries.push(`ال${rest.slice(2)}`, rest.slice(2)); if (rest.startsWith('ال')) tries.push(rest.slice(2)); };
  cut(0); if (m[1]) cut(1); if (m[2]) cut(m[1].length + 1);
  return tries.find((t) => t.length >= 3 && dict.has(t)) ?? null;
}

/** يحوّل جملة إلى كلمات. dict: خريطة wordKey ← { dur }، والأولوية لأطول عبارة مطابقة. */
export function toWords(text, dict = new Map()) {
  const raw = digits(clean(text)).replace(/\d+/g, (d) => (d.length <= 6 ? ` ${numberWords(+d)} ` : ` ${[...d].map((x) => ONES[+x]).join(' ')} `))
    .split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
  const words = [], skipped = [];
  for (let i = 0; i < raw.length;) {
    let hit = 0, key = null;
    for (let n = Math.min(4, raw.length - i); n && !hit; n--) { key = lookup(raw.slice(i, i + n).join(' '), dict); if (key) hit = n; }
    if (hit) {
      const t = raw.slice(i, i + hit).join(' ');
      words.push({ text: t, clip: key, dur: dict.get(key).dur });
      i += hit;
    } else {
      const s = spell(raw[i]);
      if (s.skipped.length) skipped.push(raw[i]);
      if (s.letters.length) words.push({ text: raw[i], letters: s.letters });
      i++;
    }
  }
  return { words, skipped };
}

const secs = (s) => digits(s).replace(',', '.').split(':').reduce((a, x) => a * 60 + +x, 0);
export const stamp = (t) => { const d = Math.round(t * 10); return `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`; };

/** يقرأ سطوراً مثل "0:03.5 نص" أو ملف SRT/VTT، أو نصاً عادياً. */
export function parseScript(text) {
  const srt = [];
  const blocks = text.replace(/\r/g, '').split(/\n\s*\n/);
  for (const b of blocks) {
    const m = b.match(/((?:\d+:)?\d+:\d+[.,]\d+)\s*-->.*\n([\s\S]+)/);
    if (m) srt.push({ start: secs(m[1]), text: m[2].replace(/<[^>]+>/g, '').replace(/\n/g, ' ').trim() });
  }
  if (srt.length) return srt;
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^([\d٠-٩]{1,3}(?::[\d٠-٩]{1,2}){1,2}(?:[.,][\d٠-٩]+)?)\s+(.*)$/), body = m ? m[2] : l;
    const [caption, sign] = body.split(/\s*\|\s*/), scene = caption.match(/^\[(.+)\]$/);
    return { start: m ? secs(m[1]) : null, text: scene ? scene[1].trim() : caption, ...(sign !== undefined && { sign }), ...(scene && { scene: true }) };
  });
}
/** عكس parseScript: «الوقت النص | كلمات الإشارة»، والمشهد بين قوسين معقوفين. */
export const formatLine = (l) => `${l.start == null ? '' : `${stamp(l.start)} `}${l.scene ? `[${l.text}]` : l.text}${l.sign === undefined ? '' : ` | ${l.sign}`}`;

const GAP = 0.35;
const cost = (w, rate) => (w.clip ? w.dur : w.letters.length / rate) + GAP;
/** يختار ما يتسع له الوقت: إشارات القاموس أولاً، ثم التهجئة، مع حفظ ترتيب الكلام. */
export function fitWords(words, budget, rate) {
  const keep = new Set();
  let left = budget + GAP;
  for (const clips of [true, false]) words.forEach((w, i) => { const c = cost(w, rate); if (!!w.clip === clips && c <= left) { keep.add(i); left -= c; } });
  return words.filter((_, i) => keep.has(i));
}

/**
 * الخط الزمني. التهجئة أبطأ من الكلام، لذا يتوقف المصدر عند نهاية كل جملة حتى تكتمل إشاراتها.
 * يعيد pieces: { t0, t1, src0, src1, text, signs: [{ t0, t1, word, letter }] }
 */
export function buildTimeline(script, { rate = 3, duration = 0, dict, cuts = null, hold = true } = {}) {
  const gap = GAP, pieces = [], skipped = [], speech = script.filter((s) => !s.scene);
  // المشاهد تُكتب أعلى الفيديو بجانب الكلام؛ وإن لم يوجد كلام صارت هي النص والإشارة.
  const scenes = duration && speech.length ? script.filter((s) => s.scene && s.start != null) : [];
  let segs = scenes.length ? speech : script, total = 0, shown = 0;
  if (duration) {
    // نرتّب الأوقات؛ وما لا وقت له يُوزَّع على المدة بحسب طول النص.
    if (segs.every((s) => s.start == null)) {
      const total = segs.reduce((a, s) => a + s.text.length, 0) || 1;
      let c = 0;
      segs = segs.map((s) => { const start = (c / total) * duration; c += s.text.length; return { ...s, start }; });
    } else {
      let last = 0;
      segs = segs.map((s) => { last = s.start ?? last; return { ...s, start: last }; });
    }
    segs = segs.filter((s) => s.start < duration).sort((a, b) => a.start - b.start);
    if (!segs.length || segs[0].start > 0) segs = [{ start: 0, text: '' }, ...segs];
  }
  // كل جملة تغطي المصدر حتى بداية التالية؛ والقص يُبقي تقاطعها مع المقاطع المحفوظة فقط.
  const spans = segs.map((s, i) => ({ text: s.text, sign: s.sign ?? s.text, a: s.start ?? 0, b: duration ? segs[i + 1]?.start ?? duration : 0, done: false }));
  const parts = !duration ? spans.map((s) => ({ s, a: 0, b: 0 }))
    : (cuts || [{ a: 0, b: duration }]).flatMap((k) => spans.map((s) => ({ s, a: Math.max(s.a, k.a), b: Math.min(s.b, k.b) })).filter((x) => x.b - x.a > 0.01));
  let t = 0;
  for (const { s, a, b } of parts) {
    const { words, skipped: sk } = s.done ? { words: [], skipped: [] } : toWords(s.sign, dict);
    s.done = true;
    skipped.push(...sk);
    const piece = { t0: t, src0: a, src1: b, text: s.text, signs: [] };
    const chosen = duration && !hold ? fitWords(words, b - a, rate) : words;
    total += words.length; shown += chosen.length;
    let c = t;
    for (const word of chosen) {
      if (word.clip) { piece.signs.push({ t0: c, t1: (c += word.dur), word, letter: -1 }); }
      else word.letters.forEach((_, k) => piece.signs.push({ t0: c, t1: (c += 1 / rate), word, letter: k }));
      c += gap;
    }
    piece.t1 = t = duration && !hold ? t + b - a : Math.max(c, t + b - a);
    pieces.push(piece);
  }
  return { pieces, scenes, duration: t, total, shown, skipped: [...new Set(skipped)] };
}

export function at(tl, t) {
  const piece = tl.pieces.find((p) => t < p.t1) || tl.pieces.at(-1);
  if (!piece) return {};
  let sign = piece.signs.find((s) => t < s.t1) || null;
  if (sign && t < sign.t0) sign = { ...sign, waiting: true };
  const src = Math.min(piece.src0 + Math.max(0, t - piece.t0), piece.src1);
  return { piece, sign, src, scene: tl.scenes.findLast((s) => src >= s.start && src < s.start + 6) || null };
}

/** موضع لحظة من المصدر في الفيديو الناتج؛ والمحذوفة تنتقل إلى أول مقطع باقٍ بعدها. */
export function toOutput(tl, src) {
  const p = tl.pieces.find((x) => src < x.src1);
  return p ? p.t0 + Math.max(0, src - p.src0) : tl.duration;
}

// عمليات القص على قائمة المقاطع المحفوظة [{ a, b }].
export const splitCut = (cuts, t) => cuts.flatMap((c) => (t > c.a + 0.1 && t < c.b - 0.1 ? [{ a: c.a, b: t }, { a: t, b: c.b }] : [c]));
export function trimCut(cuts, i, edge, t, duration) {
  const c = { ...cuts[i] };
  if (edge === 'a') c.a = Math.min(Math.max(t, cuts[i - 1]?.b ?? 0), c.b - 0.1);
  else c.b = Math.max(Math.min(t, cuts[i + 1]?.a ?? duration), c.a + 0.1);
  return cuts.map((x, k) => (k === i ? c : x));
}
