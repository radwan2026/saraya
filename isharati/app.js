import { LETTERS, wordKey, parseScript, buildTimeline, at, stamp, toOutput, formatLine } from './core.js';
import { draw } from './render.js';
import { exportVideo, seek } from './export.js';
import { createEditor } from './editor.js';
import { LISTS, termFromFile, withAliases } from './starter.js';
import { capture } from './motion.js';
import { helper, gloss, scenes, reason } from './understand.js';
import { makeZip, readZip } from './zip.js';

const $ = (id) => document.getElementById(id);
const ctx = $('view').getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const assets = { letters: {}, hands: {}, clips: new Map(), mark: null };
const media = { file: null, audio: null, video: null, url: null, duration: 0 };
const signs = new Map();
let editor, tl, now = 0, playing = false, busy = false, source = null, audioCtx = null, saved = null;

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });
const say = (id, text) => { $(id).textContent = text; };

// ---------- الخط الزمني والمعاينة ----------
function size() {
  if ($('mode').value !== 'pip' || !media.video) return $('size').value.split('x').map(Number);
  const k = Math.min(1, 1280 / Math.max(media.video.videoWidth, media.video.videoHeight));
  return [media.video.videoWidth, media.video.videoHeight].map((n) => Math.max(2, Math.round((n * k) / 2) * 2));
}
const options = () => ({ mode: $('mode').value, side: $('side').value, assets, video: media.video, still, who: $('who').value, captions: $('captions').value === 'on' });
function rebuild() {
  tl = buildTimeline(parseScript($('script').value), { rate: +$('rate').value, duration: media.duration, dict: assets.clips, cuts: media.duration ? editor.cuts : null, hold: $('pace').value === 'hold' });
  const [W, H] = size();
  if ($('view').width !== W || $('view').height !== H) { $('view').width = W; $('view').height = H; }
  say('rateOut', $('rate').value);
  $('seek').max = tl.duration || 1;
  now = Math.min(now, tl.duration);
  $('export').disabled = busy || !tl.pieces.some((p) => p.text);
  $('pace').disabled = !media.duration;
  $('size').disabled = $('mode').value === 'pip';
  $('side').disabled = $('mode').value !== 'pip';
  const parts = [`مدة الفيديو الناتج ${stamp(tl.duration)}`];
  if (media.duration && tl.duration > tl.pieces.reduce((a, p) => a + p.src1 - p.src0, 0) + 0.5) parts.push('أطول من المقطع لأنه يتوقف حتى تكتمل الإشارات');
  if (tl.shown < tl.total) parts.push(`يتسع الوقت لإشارات ${tl.shown} من ${tl.total} كلمة${$('captions').value === 'on' ? '، والباقي في النص المكتوب' : ''}`);
  if (tl.skipped.length) parts.push(`كلمات بلا إشارة، اكتبها بحروف عربية: ${tl.skipped.join('، ')}`);
  say('note', `${parts.join('. ')}.`);
  if (media.duration) editor.render(parseScript($('script').value));
  paint();
}
async function paint(fromPlay) {
  const { sign, src } = at(tl, now);
  if (media.duration) editor.head(src ?? 0);
  if (!fromPlay) {
    if (media.video && $('mode').value === 'pip') await seek(media.video, src);
    const el = sign?.letter < 0 && assets.clips.get(sign.word.clip)?.el;
    if (el?.tagName === 'VIDEO') await seek(el, Math.max(0, now - sign.t0));
  }
  draw(ctx, $('view').width, $('view').height, tl, now, options());
  $('seek').value = now; say('clock', stamp(now));
}
function stop() {
  playing = false; say('play', 'تشغيل');
  try { source?.stop(); } catch { /* انتهى */ }
  source = null; media.video?.pause();
  for (const c of assets.clips.values()) c.el.pause?.();
}
function play() {
  if (playing) return stop();
  if (busy || !tl.duration) return;
  if (now >= tl.duration - 0.05) now = 0;
  playing = true; say('play', 'إيقاف');
  audioCtx ??= new AudioContext(); audioCtx.resume();
  const t0 = performance.now() - now * 1000;
  let current = null, lastSign = null;
  const tick = () => {
    if (!playing) return;
    now = (performance.now() - t0) / 1000;
    if (now >= tl.duration) { now = tl.duration; stop(); paint(); return; }
    const { piece, sign, src } = at(tl, now), live = src < piece.src1 - 0.02;
    if (piece !== current) {
      current = piece;
      try { source?.stop(); } catch { /* انتهى */ }
      source = null;
      if (media.audio && live) {
        source = audioCtx.createBufferSource(); source.buffer = media.audio; source.connect(audioCtx.destination);
        source.start(0, src, piece.src1 - src);
      }
      if (media.video && $('mode').value === 'pip') { media.video.currentTime = src; if (live) media.video.play().catch(() => {}); }
    }
    if (!live) media.video?.pause();
    const key = sign && `${sign.t0}`;
    if (key !== lastSign) {
      lastSign = key;
      const el = sign?.letter < 0 && assets.clips.get(sign.word.clip)?.el;
      if (el?.tagName === 'VIDEO') { el.currentTime = 0; el.play().catch(() => {}); }
    }
    paint(true);
    requestAnimationFrame(tick);
  };
  tick();
}

// ---------- الملفات ----------
const once = (el, ev) => new Promise((ok, no) => { el.addEventListener(ev, ok, { once: true }); el.addEventListener('error', () => no(new Error('تعذّر فتح الملف')), { once: true }); });
async function makeVideo(blob) {
  const el = document.createElement('video');
  Object.assign(el, { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(blob) });
  await once(el, 'loadeddata');
  if (!Number.isFinite(el.duration)) { el.currentTime = 1e7; await once(el, 'durationchange'); el.currentTime = 0; }
  return el;
}
function clearMedia() {
  stop();
  if (media.video) URL.revokeObjectURL(media.video.src);
  Object.assign(media, { file: null, audio: null, video: null, duration: 0 });
  $('file').value = ''; $('mediaRow').hidden = $('edit').hidden = true; $('mode').options[1].disabled = true;
  if ($('mode').value === 'pip') $('mode').value = 'full';
  say('fileName', 'ارفع فيديو MP4 أو ملفاً صوتياً'); say('asrStatus', '');
}
async function openFile(file) {
  if (!file || busy) return;
  if (/\.(srt|vtt|txt)$/i.test(file.name)) {
    $('script').value = parseScript(await file.text()).map(formatLine).join('\n');
    say('asrStatus', `أُدرج النص من ${file.name}`);
    return rebuild();
  }
  clearMedia();
  say('fileName', file.name); say('asrStatus', 'نقرأ الملف…');
  try {
    try { media.audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer()); } catch { media.audio = null; }
    try { const v = await makeVideo(file); if (v.videoWidth) media.video = v; } catch { /* صوت فقط */ }
    if (!media.audio && !media.video) throw new Error('لم يتعرّف المتصفح على صيغة الملف. جرّب MP4 أو MP3 أو WAV.');
    media.file = file; media.duration = media.video?.duration || media.audio.duration;
    $('mediaRow').hidden = $('edit').hidden = false; editor.open(media); $('listen').disabled = !media.audio; $('scene').hidden = !media.video;
    if (media.video) { $('mode').options[1].disabled = false; $('mode').value = 'pip'; }
    if ($('script').value === $('script').defaultValue) $('script').value = '';
    say('asrStatus', media.audio ? 'الملف جاهز. فرّغ الكلام تلقائياً، أو اكتب النص بنفسك مع وقت كل جملة، مثل: 0:03 مرحبا' : 'لا يوجد صوت في هذا الفيديو. اكتب النص بنفسك.');
  } catch (e) { clearMedia(); say('asrStatus', e.message); }
  now = 0; rebuild();
}

// ---------- تفريغ الكلام ----------
let worker = null;
async function listen() {
  if (!media.audio || busy) return;
  $('listen').disabled = true; say('asrStatus', 'نجهّز نموذج التفريغ…');
  const n = Math.ceil(media.audio.duration * 16000), off = new OfflineAudioContext(1, n, 16000), s = off.createBufferSource();
  s.buffer = media.audio; s.connect(off.destination); s.start();
  const pcm = (await off.startRendering()).getChannelData(0), file = media.file;
  const end = () => { $('listen').disabled = false; };
  worker ??= new Worker('asr.js', { type: 'module' });
  worker.onerror = () => { worker = null; end(); say('asrStatus', 'تعذّر تشغيل التفريغ في هذا المتصفح. اكتب النص بنفسك أو ارفع ملف SRT.'); };
  worker.onmessage = ({ data }) => {
    if (data.status) return say('asrStatus', data.status);
    end();
    if (data.error) return say('asrStatus', `تعذّر التفريغ: ${data.error}. اكتب النص بنفسك أو ارفع ملف SRT.`);
    if (file !== media.file) return;
    if (!data.lines.length) return say('asrStatus', 'لم نجد كلاماً واضحاً في الملف.');
    $('script').value = data.lines.map((l) => `${stamp(l.start)} ${l.text}`).join('\n');
    say('asrStatus', `اكتمل التفريغ. راجع النص وصحّحه، وبخاصة الآيات والأحاديث، فالتفريغ التلقائي يخطئ.${$('aiBox').hidden ? '' : ' ثم لخّص المعنى إلى إشارات.'}`);
    rebuild();
  };
  worker.postMessage(pcm, [pcm.buffer]);
}

// ---------- المعنى والمشاهد ----------
async function assist(button, work) {
  if (busy) return;
  stop(); busy = true; $('export').disabled = true;
  const locked = [$('gloss'), $('scene'), $('script'), $('listen'), $('clear'), $('file')].filter((e) => !e.disabled);
  locked.forEach((e) => { e.disabled = true; });
  let done;
  const before = $('script').value;
  try { done = await work((m) => say('aiStatus', m)); } catch (e) { done = `${reason(e)}.`; }
  busy = false; locked.forEach((e) => { e.disabled = false; });
  if ($('script').value !== before) { $('aiUndo').hidden = false; $('aiUndo').onclick = () => { $('script').value = before; $('aiUndo').hidden = true; say('aiStatus', 'عاد النص كما كان.'); remember(); stop(); rebuild(); }; }
  now = 0; rebuild(); say('aiStatus', done);
}
const terms = () => [...signs.values()].map((c) => c.term);
$('gloss').onclick = () => assist($('gloss'), async (tell) => {
  const all = parseScript($('script').value), lines = all.filter((l) => !l.scene);
  if (!lines.length) return 'فرّغ الكلام أو اكتب النص أولاً.';
  const plan = buildTimeline(lines, { duration: media.duration }).pieces.filter((p) => p.text);
  const seconds = lines.map((_, i) => (media.duration ? Math.max(1, plan.filter((p) => p.text === lines[i].text).reduce((a, p) => a + p.src1 - p.src0, 0)) : 6));
  const { signs: got, fixes, quran } = await gloss(lines, seconds, terms(), +$('rate').value, tell);
  got.forEach((v, i) => { lines[i].sign = v; }); fixes.forEach((v, i) => { lines[i].text = v; });
  $('script').value = all.map(formatLine).join('\n'); remember();
  const ok = `لُخّص ${got.size} من ${lines.length} سطر، وصُحّح إملاء ${fixes.size}. راجع النص وكلمات الإشارة بعد العلامة |`;
  return quran.length ? `${ok}. دقّق هذه الأسطر من المصدر، فهي آيات أو أحاديث: ${quran.map((i) => (lines[i].start == null ? i + 1 : stamp(lines[i].start))).join('، ')}.` : `${ok}.`;
});
$('scene').onclick = () => assist($('scene'), async (tell) => {
  const found = await scenes(media.video, editor.cuts, terms(), tell);
  if (!found.length) return 'لم نجد مشاهد تحتاج إلى وصف.';
  const rest = media.file && $('script').value.trim() ? parseScript($('script').value).filter((l) => !l.scene) : [];
  const timed = rest.some((l) => l.start != null) ? rest : [];
  $('script').value = [...timed, ...found].sort((a, b) => (a.start ?? 0) - (b.start ?? 0)).map(formatLine).join('\n');
  return `أُضيف وصف ${found.length} من المشاهد. راجعه قبل التصدير.`;
});
helper().then((s) => { $('aiBox').hidden = !s; });

// ---------- التصدير ----------
async function run() {
  stop(); busy = true; $('export').disabled = true; $('bar').hidden = false; $('result').hidden = true;
  say('exportStatus', 'نصدّر الفيديو. أبقِ هذه الصفحة مفتوحة.');
  const [W, H] = size(), locked = [...document.querySelectorAll('.work select,.work input,.work textarea,.dict button,.dict input,.edit button,.edit input,.starter button,#letters button,#clear,#seek')].filter((e) => !e.disabled);
  locked.forEach((e) => { e.disabled = true; });
  try {
    const { blob, silent } = await exportVideo({ tl, W, H, opts: { ...options(), still: false }, audio: media.audio, file: media.file, onProgress: (p) => { $('bar').value = p; } });
    if (saved) URL.revokeObjectURL($('out').src);
    saved = blob; $('out').src = URL.createObjectURL(blob); $('result').hidden = false;
    say('exportStatus', `الفيديو جاهز، ${(blob.size / 1e6).toFixed(1)} م.ب${silent ? '. هذا المتصفح لا يرمّز الصوت، فالفيديو صامت' : ''}.`);
  } catch (e) { say('exportStatus', `تعذّر التصدير: ${e.message}`); }
  busy = false; locked.forEach((e) => { e.disabled = false; }); $('bar').hidden = true; rebuild();
}
async function download(filename, data) {
  try {
    if (window.claude?.use) {
      const d = await window.claude.use('downloads');
      if (!d) return false;
      await d.save({ filename, data });
    } else {
      const a = document.createElement('a'), url = URL.createObjectURL(data);
      a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    return true;
  } catch { return false; }
}
const save = async () => { if (!(await download('isharati.mp4', saved))) say('exportStatus', 'لم يكتمل الحفظ. حاول مرة أخرى، أو اضغط مطولاً على الفيديو لحفظه.'); };

// ---------- القاموس ----------
const db = new Promise((ok) => {
  try {
    const r = indexedDB.open('isharati', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('signs', { keyPath: 'key' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  } catch { ok(null); }
});
const store = async (mode, fn) => { const d = await db; if (!d) return null; return new Promise((ok, no) => { const r = fn(d.transaction('signs', mode).objectStore('signs')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
async function addClip({ key, term, blob, motion }) {
  let el, dur;
  if (blob.type.startsWith('image/')) { el = await load(URL.createObjectURL(blob)); dur = 1.5; }
  else { el = await makeVideo(blob); if (!el.videoWidth) throw new Error('بلا صورة'); dur = Math.min(el.duration, 15); }
  signs.set(key, { term, el, dur, blob, motion });
}
const TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const EXT = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** يضيف مجموعة إشارات ويحفظها، ثم يلخّص ما نجح وما لم ينجح. */
async function addMany(items, unnamed = []) {
  if (busy) return;
  stop();
  const ok = [], bad = [];
  let kept = true;
  for (const { key, term, blob } of items) {
    say('dictStatus', `نضيف ${ok.length + bad.length + 1} من ${items.length}…`);
    try {
      await addClip({ key, term, blob }); ok.push(term);
      if ((await store('readwrite', (o) => o.put({ key, term, blob })).catch(() => null)) == null) kept = false;
    } catch { bad.push(term); }
  }
  const out = [];
  if (ok.length) out.push(ok.length > 5 ? `أُضيفت ${ok.length} إشارة` : `أُضيفت: ${ok.join('، ')}`);
  if (ok.length && !kept) out.push('المتصفح لم يسمح بالحفظ الدائم، فاحفظ القاموس في ملف قبل الإغلاق');
  if (bad.length) out.push(`تعذّر فتح: ${bad.join('، ')}. جرّب MP4 أو JPG`);
  if (unnamed.length) out.push(`سمِّ هذه الملفات بالكلمة العربية ثم أعد رفعها: ${unnamed.join('، ')}`);
  say('dictStatus', out.length ? `${out.join('. ')}.` : 'لم نجد إشارات في الملفات.');
  listTerms(); rebuild();
}
async function addFiles(files) {
  const items = [], unnamed = [];
  const take = (name, blob) => {
    const type = TYPES[name.split('.').pop().toLowerCase()], t = termFromFile(name);
    if (type && t) items.push({ ...t, blob: blob.slice(0, blob.size, type) }); else unnamed.push(name.split('/').pop());
  };
  try {
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) (await readZip(f)).forEach((z) => take(z.name, z.blob)); else take(f.name, f);
    }
  } catch (e) { return say('dictStatus', `${e.message}.`); }
  await addMany(items, unnamed);
}
async function backup() {
  if (!signs.size) return say('dictStatus', 'القاموس فارغ. أضف إشارة أولاً.');
  say('dictStatus', 'نجهّز الملف…');
  const zip = await makeZip([...signs.values()].map((c) => ({ name: `${c.term}.${EXT[c.blob.type] || 'mp4'}`, blob: c.blob })));
  say('dictStatus', (await download('isharati-dictionary.zip', zip)) ? `حُفظ القاموس، وفيه ${signs.size} إشارة. افتحه على أي جهاز بزر «رفع عدة إشارات».` : 'لم يكتمل حفظ الملف. حاول مرة أخرى.');
}
const waiting = () => [...signs].filter(([, c]) => !c.motion);
function moveBox() {
  const n = waiting().length;
  $('moveBox').hidden = !$('who').value || !n;
  if (n) say('moveStatus', `${n === 1 ? 'إشارة واحدة' : `${n} إشارات`} في القاموس تظهر بمقطعها الأصلي. حوّلها لتؤديها الشخصية.`);
}
async function convert() {
  if (busy) return;
  stop(); busy = true; $('move').disabled = $('export').disabled = true;
  const bad = [], list = waiting();
  for (const [i, [key, c]] of list.entries()) {
    try {
      c.motion = await capture(c.el, c.dur, (m) => say('moveStatus', `${c.term} (${i + 1} من ${list.length}): ${m}`));
      await store('readwrite', (o) => o.put({ key, term: c.term, blob: c.blob, motion: c.motion })).catch(() => {});
    } catch (e) { bad.push(`${c.term}: ${e.message}`); if (e.cause) break; }
  }
  busy = false; $('move').disabled = false; assets.clips = withAliases(signs); moveBox(); rebuild();
  if (bad.length) say('moveStatus', `${bad.join('. ')}. ستظهر بمقطعها الأصلي.`);
}
let target = null, listNo = 0;
function listTerms() {
  assets.clips = withAliases(signs); moveBox();
  const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const count = (l) => { const w = l.groups.flatMap((g) => g.words); return [w.filter((x) => signs.has(x.key)).length, w.length]; };
  $('lists').replaceChildren(...LISTS.map((l, i) => { const [d, n] = count(l), b = make('button', { type: 'button', className: i === listNo ? 'on' : '', textContent: `${l.title} ${d}/${n}`, onclick: () => { listNo = i; listTerms(); $('lists').children[i].focus(); } }); b.setAttribute('aria-pressed', i === listNo); return b; }));
  const [done, size] = count(LISTS[listNo]);
  say('starterCount', `${done} من ${size}`); $('starterBar').max = size; $('starterBar').value = done;
  $('starter').replaceChildren(...LISTS[listNo].groups.map((g) => make('div', {}, make('h3', { textContent: g.group }), make('div', { className: 'row' }, ...g.words.map((w) => {
    const has = signs.has(w.key);
    return make('button', { type: 'button', className: has ? 'done' : '', ariaLabel: `${w.term}، ${has ? 'مضافة، اضغط لاستبدالها' : 'اضغط لإضافة إشارتها'}`, onclick: () => { target = w; $('pick').click(); } },
      make('b', { textContent: has ? `✓ ${w.term}` : w.term }), ...(w.alts.length ? [make('small', { textContent: w.alts.join('، ') })] : []));
  })))));
  $('terms').replaceChildren(...(signs.size ? [...signs].map(([key, c]) => make('li', {}, make('span', { textContent: c.term }), make('button', {
    type: 'button', textContent: 'حذف', ariaLabel: `حذف ${c.term}`,
    onclick: async () => { stop(); signs.delete(key); await store('readwrite', (o) => o.delete(key)).catch(() => {}); listTerms(); rebuild(); },
  }))) : [make('li', { className: 'empty', textContent: 'لا توجد إشارات بعد. ابدأ من قوائم الكلمات في الأسفل.' })]));
}
$('move').onclick = convert; $('who').oninput = () => { stop(); moveBox(); rebuild(); };
$('pick').onchange = async () => { const f = $('pick').files[0], w = target; $('pick').value = ''; if (f && w) await addMany([{ key: w.key, term: w.term, blob: f }]); };
$('many').onclick = () => $('manyFiles').click();
$('manyFiles').onchange = async () => { const f = [...$('manyFiles').files]; $('manyFiles').value = ''; await addFiles(f); };
$('backup').onclick = backup;
$('dictForm').onsubmit = async (e) => {
  e.preventDefault();
  const term = $('term').value.trim(), key = wordKey(term), blob = $('clip').files[0];
  if (!key || !blob) return say('dictStatus', 'اكتب الكلمة بحروف واضحة واختر ملفاً.');
  if (key.split(' ').length > 4) return say('dictStatus', 'العبارة حتى أربع كلمات.');
  await addMany([{ key, term, blob }]); $('dictForm').reset();
};

// ---------- الربط ----------
$('letters').innerHTML = Object.entries(LETTERS).map(([l, f]) => `<button type="button" data-l="${l}" aria-label="حرف ${l}"><img src="letters/${f}.jpg" alt="" loading="lazy">${l}</button>`).join('');
$('letters').onclick = (e) => { const b = e.target.closest('button'); if (b) { $('script').value += b.dataset.l; remember(); rebuild(); } };
const remember = () => { if (!media.file) try { localStorage.setItem('isharati-text', $('script').value); } catch { /* غير متاح */ } };
$('script').oninput = () => { stop(); remember(); rebuild(); };
for (const id of ['mode', 'size', 'side', 'rate', 'pace', 'captions']) $(id).oninput = () => { stop(); rebuild(); };
$('seek').oninput = () => { stop(); now = +$('seek').value; paint(); };
$('play').onclick = play; $('listen').onclick = listen; $('export').onclick = run; $('save').onclick = save;
$('clear').onclick = () => { clearMedia(); now = 0; rebuild(); };
$('file').onchange = () => openFile($('file').files[0]);
$('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = (e) => { e.preventDefault(); $('drop').classList.remove('over'); openFile(e.dataTransfer.files[0]); };

const setLines = (lines) => {
  $('script').value = lines.map(formatLine).join('\n');
  stop(); rebuild();
};
editor = createEditor({
  isBusy: () => busy,
  getLines: () => parseScript($('script').value), setLines,
  onSeek: (src) => { stop(); now = Math.min(toOutput(tl, src), tl.duration); paint(); },
  onCuts: () => { const { src } = at(tl, now); stop(); rebuild(); now = Math.min(toOutput(tl, src ?? 0), tl.duration); paint(); },
});

try { $('script').value = localStorage.getItem('isharati-text') || $('script').value; } catch { /* غير متاح */ }
$('export').disabled = true;
assets.mark = await load('mark.png');
await Promise.all(Object.values(LETTERS).map(async (f) => { [assets.letters[f], assets.hands[f]] = await Promise.all([load(`letters/${f}.jpg`), load(`hands/${f}.png`)]); }));
for (const row of (await store('readonly', (o) => o.getAll()).catch(() => null)) || []) await addClip(row).catch(() => {});
listTerms();
await Promise.race([document.fonts.load('700 40px Alexandria', 'ا'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
now = 0.4; rebuild();
