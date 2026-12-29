import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { LETTERS, spell, toWords, numberWords, parseScript, buildTimeline, at, wordKey, stamp, splitCut, trimCut, toOutput, formatLine, fitWords, lookup } from '../isharati/core.js';
import { LISTS, termFromFile, withAliases } from '../isharati/starter.js';
import { WRIST, frameAt } from '../isharati/avatar.js';
import { fillGaps, normalize } from '../isharati/motion.js';
import { makeZip, readZip } from '../isharati/zip.js';

const signs = (w) => spell(w).letters.map((l) => l.sign);

test('كل حرف له صورة', () => {
  assert.equal(Object.keys(LETTERS).length, 30);
  for (const f of Object.values(LETTERS)) assert.ok(existsSync(new URL(`../isharati/letters/${f}.jpg`, import.meta.url)), f);
});
test('التهجئة: الهمزات والتشكيل ولام ألف', () => {
  assert.deepEqual(signs('سَلَامٌ'), ['seen', 'lamalef', 'meem']);
  assert.deepEqual(signs('الأب'), ['alef', 'lamalef', 'beh']);
  assert.deepEqual(signs('مدرسة'), ['meem', 'dal', 'reh', 'seen', 'tehmarbuta']);
  assert.deepEqual(signs('سؤال'), ['seen', 'waw', 'alef', 'lam']);
});
test('الأرقام تُكتب كلمات', () => {
  assert.equal(numberWords(15), 'خمسة عشر');
  assert.equal(numberWords(2026), 'ألفان وستة وعشرون');
  assert.equal(numberWords(300), 'ثلاثمئة');
  assert.deepEqual(toWords('٢٥').words.map((w) => w.text), ['خمسة', 'وعشرون']);
});
test('الكلمات اللاتينية يُبلَّغ عنها ولا تُحذف بصمت', () => {
  assert.deepEqual(toWords('أحب Python').skipped, ['Python']);
});
test('القاموس يقدّم أطول عبارة', () => {
  const dict = new Map([[wordKey('السلام عليكم'), { dur: 2 }], [wordKey('السلام'), { dur: 1 }]]);
  const { words } = toWords('السلام عليكم يا أحمد', dict);
  assert.equal(words[0].clip, wordKey('السلام عليكم'));
  assert.equal(words[0].dur, 2);
  assert.equal(words.length, 3);
});
test('قراءة الأوقات و SRT', () => {
  assert.deepEqual(parseScript('0:03.5 مرحبا\nأهلا'), [{ start: 3.5, text: 'مرحبا' }, { start: null, text: 'أهلا' }]);
  assert.deepEqual(parseScript('1\n00:01:02,500 --> 00:01:04,000\nمرحبا\nبكم\n\n2\n00:01:05,000 --> 00:01:06,000\nنعم'),
    [{ start: 62.5, text: 'مرحبا بكم' }, { start: 65, text: 'نعم' }]);
  assert.equal(stamp(59.97), '1:00.0');
});
test('الخط الزمني يوقف المصدر حتى تكتمل الإشارة ويغطي المصدر كله', () => {
  const tl = buildTimeline([{ start: 1, text: 'مدرسة' }, { start: 2, text: 'باب' }], { rate: 2, duration: 10 });
  assert.equal(tl.pieces.length, 3);
  assert.equal(tl.pieces.reduce((a, p) => a + p.src1 - p.src0, 0), 10);
  const p = tl.pieces[1];
  assert.ok(p.t1 - p.t0 > 2.5);
  assert.equal(at(tl, p.t1 - 0.01).src, 2);
  for (let i = 1; i < tl.pieces.length; i++) assert.equal(tl.pieces[i].t0, tl.pieces[i - 1].t1);
});
test('نص بلا أوقات يُوزَّع على مدة المقطع، والنص الفارغ لا يكسر شيئاً', () => {
  assert.equal(buildTimeline(parseScript('اب\nجد'), { duration: 8 }).pieces[1].src0, 4);
  assert.deepEqual(at(buildTimeline([]), 0), {});
});
test('القص: المحذوف يختفي من الناتج ومعه جمله', () => {
  let cuts = splitCut(splitCut([{ a: 0, b: 10 }], 3), 6);
  assert.equal(cuts.length, 3);
  cuts = cuts.filter((_, i) => i !== 1);
  const tl = buildTimeline([{ start: 0, text: 'اب' }, { start: 4, text: 'محذوفة' }, { start: 5.5, text: 'باقية' }], { rate: 20, duration: 10, cuts });
  assert.equal(tl.pieces.reduce((a, p) => a + p.src1 - p.src0, 0), 7);
  assert.deepEqual(tl.pieces.map((p) => p.text), ['اب', 'باقية']);
  assert.equal(toOutput(tl, 4), 3);
  assert.equal(toOutput(tl, 7), 4);
});
test('القص: جملة موزعة على مقطعين تُشار مرة واحدة، والتقصير لا يتجاوز الجار', () => {
  const tl = buildTimeline([{ start: 0, text: 'اب' }], { duration: 10, cuts: [{ a: 0, b: 2 }, { a: 5, b: 10 }] });
  assert.deepEqual(tl.pieces.map((p) => p.signs.length), [2, 0]);
  const cuts = [{ a: 0, b: 2 }, { a: 5, b: 10 }];
  assert.equal(trimCut(cuts, 1, 'a', 1, 10)[1].a, 2);
  assert.equal(trimCut(cuts, 0, 'b', -4, 10)[0].b, 0.1);
});
test('القائمتان: 50 كلمة في كل منهما بلا مفاتيح مكررة', () => {
  for (const l of LISTS) assert.equal(l.groups.flatMap((g) => g.words).length, 50, l.title);
  const words = LISTS.flatMap((l) => l.groups).flatMap((g) => g.words), keys = words.flatMap((w) => w.keys);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every((k) => k.split(' ').length <= 4));
});
test('المرادف الليبي يستخدم إشارة كلمته، والإشارة الخاصة تتقدم', () => {
  const a = { dur: 1 }, b = { dur: 2 };
  let d = withAliases(new Map([[wordKey('كيف حالك'), a]]));
  assert.deepEqual(toWords('شن حالك اليوم', d).words.map((w) => !!w.clip), [true, false]);
  d = withAliases(new Map([[wordKey('كيف حالك'), a], [wordKey('شن حالك'), b]]));
  assert.equal(d.get(wordKey('شن حالك')), b);
});
test('أسماء الملفات', () => {
  assert.equal(termFromFile('شُكراً_2.mp4').term, 'شكرا');
  assert.equal(termFromFile('a/وين.mov').term, 'أين');
  assert.equal(termFromFile('سيارة (1).mp4').term, 'سيارة');
  assert.equal(termFromFile('IMG_1234.mov'), null);
});
test('ZIP ذهاباً وإياباً بأسماء عربية', async () => {
  const z = await makeZip([{ name: 'شكرا.mp4', blob: new Blob(['abc']) }, { name: 'نعم.jpg', blob: new Blob(['xy']) }]);
  const r = await readZip(z);
  assert.deepEqual(r.map((f) => f.name), ['شكرا.mp4', 'نعم.jpg']);
  assert.equal(await r[1].blob.text(), 'xy');
  await assert.rejects(readZip(new Blob(['nope'])));
});
test('الشخصية: لكل حرف يد ومعصم', () => {
  for (const f of Object.values(LETTERS)) { assert.equal(WRIST[f]?.length, 5, f); assert.ok(existsSync(new URL(`../isharati/hands/${f}.png`, import.meta.url)), f); }
});
test('الحركة: الفجوة القصيرة تُملأ والطويلة تبقى، والاستيفاء بين الإطارات', () => {
  assert.deepEqual(fillGaps([[[0, 0]], null, [[2, 4]]])[1], [[1, 2]]);
  assert.equal(fillGaps([[[0, 0]], ...Array(9).fill(null), [[2, 4]]])[3], null);
  assert.equal(fillGaps([null, [[1, 1]]])[0], null);
  const fr = (x) => ({ p: [[x, 0, 0]], l: x ? [[x, 0, 0]] : null, r: null, f: [0, 0, 0, 1] });
  const f = frameAt({ fps: 10, frames: [fr(0), fr(1)] }, 0.05);
  assert.equal(f.p[0][0], 0.5); assert.equal(f.r, null);
  assert.equal(normalize([{ pose: null }], 15), null);
});
test('سطر النص: كلمات الإشارة والمشهد ذهاباً وإياباً', () => {
  for (const l of ['0:03.0 نص كامل | نص', '0:04.5 [إمام على المنبر] | إمام', 'كلام فقط', '0:01.0 كلام | ']) assert.equal(formatLine(parseScript(l)[0]).trim(), l.trim());
});
test('سرعة الأصل: المدة لا تتغير، والقاموس يتقدم على التهجئة', () => {
  const dict = new Map([[wordKey('شكرا'), { dur: 1 }]]);
  const tl = buildTimeline([{ start: 0, text: 'النص الكامل المكتوب', sign: 'مستشفى كبيرة شكرا' }], { rate: 3, duration: 3, dict, hold: false });
  assert.equal(tl.duration, 3);
  assert.deepEqual([tl.shown, tl.total], [1, 3]);
  assert.ok(tl.pieces[0].signs[0].word.clip);
  assert.equal(tl.pieces[0].text, 'النص الكامل المكتوب');
  assert.equal(fitWords(toWords('اب جد').words, 10, 3).length, 2);
});
test('المشاهد تظهر بجانب الكلام، وتصير هي النص حين لا كلام', () => {
  const sc = { start: 2, text: 'منبر', sign: 'إمام', scene: true };
  const tl = buildTimeline([{ start: 0, text: 'كلام' }, sc], { duration: 20, hold: false });
  assert.equal(tl.pieces.length, 1);
  assert.equal(at(tl, 3).scene.text, 'منبر'); assert.equal(at(tl, 9).scene, null);
  const only = buildTimeline([sc], { duration: 20, hold: false });
  assert.equal(only.pieces[1].text, 'منبر'); assert.equal(only.pieces[1].signs[0].word.text, 'إمام');
});
test('الحروف المتصلة بالكلمة لا تمنع إشارتها', () => {
  const d = withAliases(new Map(['صلاة', 'صبر', 'مسجد', 'الله', 'الدين', 'سيارة'].map((t) => [wordKey(t), { dur: 1 }])));
  for (const [w, t] of [['والصلاة', 'الصلاة'], ['بالصبر', 'الصبر'], ['للمسجد', 'المسجد'], ['وبالله', 'الله'], ['وصبر', 'صبر'], ['السيارة', 'سيارة'], ['لله', 'لله']]) assert.equal(lookup(w, d), wordKey(t), w);
  // «والدين» كلمة معروفة لم تُصوَّر، فلا تصير «الدين».
  assert.equal(lookup('والدين', d), null);
  for (const w of ['أمام', 'كبير', 'صابر', 'وصل']) assert.equal(lookup(w, d), null, w);
  assert.equal(toWords('صلى الله عليه وسلم', withAliases(new Map([[wordKey('صلى الله عليه وسلم'), { dur: 2 }]]))).words.length, 1);
});
