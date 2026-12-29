import { LETTERS, wordKey, parseScript, buildTimeline, at, stamp, toOutput } from './core.js';
import { draw } from './render.js';
import { exportVideo, seek } from './export.js';
import { createEditor } from './editor.js';

const $ = (id) => document.getElementById(id);
const ctx = $('view').getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const assets = { letters: {}, clips: new Map(), mark: null };
const media = { file: null, audio: null, video: null, url: null, duration: 0 };
let editor, tl, now = 0, playing = false, busy = false, source = null, audioCtx = null, saved = null;

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });
const say = (id, text) => { $(id).textContent = text; };

// ---------- الخط الزمني والمعاينة ----------
function size() {
  if ($('mode').value !== 'pip' || !media.video) return $('size').value.split('x').map(Number);
  const k = Math.min(1, 1280 / Math.max(media.video.videoWidth, media.video.videoHeight));
  return [media.video.videoWidth, media.video.videoHeight].map((n) => Math.max(2, Math.round((n * k) / 2) * 2));
}
const options = () => ({ mode: $('mode').value, side: $('side').value, assets, video: media.video, still });
function rebuild() {
  tl = buildTimeline(parseScript($('script').value), { rate: +$('rate').value, duration: media.duration, dict: assets.clips, cuts: media.duration ? editor.cuts : null });
  const [W, H] = size();
  if ($('view').width !== W || $('view').height !== H) { $('view').width = W; $('view').height = H; }
  say('rateOut', $('rate').value);
  $('seek').max = tl.duration || 1;
  now = Math.min(now, tl.duration);
  $('export').disabled = busy || !tl.pieces.some((p) => p.signs.length);
  $('size').disabled = $('mode').value === 'pip';
  $('side').disabled = $('mode').value !== 'pip';
  const parts = [`مدة الفيديو الناتج ${stamp(tl.duration)}`];
  if (media.duration && tl.duration > tl.pieces.reduce((a, p) => a + p.src1 - p.src0, 0) + 0.5) parts.push('أطول من المقطع لأنه يتوقف حتى تكتمل الإشارات');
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
    $('script').value = parseScript(await file.text()).map((s) => (s.start == null ? s.text : `${stamp(s.start)} ${s.text}`)).join('\n');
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
    $('mediaRow').hidden = $('edit').hidden = false; editor.open(media); $('listen').disabled = !media.audio;
    if (media.video) { $('mode').options[1].disabled = false; $('mode').value = 'pip'; }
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
    say('asrStatus', 'اكتمل التفريغ. راجع النص وصحّحه قبل التصدير، فالتفريغ التلقائي يخطئ.');
    rebuild();
  };
  worker.postMessage(pcm, [pcm.buffer]);
}

// ---------- التصدير ----------
async function run() {
  stop(); busy = true; $('export').disabled = true; $('bar').hidden = false; $('result').hidden = true;
  say('exportStatus', 'نصدّر الفيديو. أبقِ هذه الصفحة مفتوحة.');
  const [W, H] = size(), locked = [...document.querySelectorAll('.work select,.work input,.work textarea,.dict button,.dict input,.edit button,.edit input,#letters button,#clear,#seek')].filter((e) => !e.disabled);
  locked.forEach((e) => { e.disabled = true; });
  try {
    const { blob, silent } = await exportVideo({ tl, W, H, opts: { ...options(), still: false }, audio: media.audio, onProgress: (p) => { $('bar').value = p; } });
    if (saved) URL.revokeObjectURL($('out').src);
    saved = blob; $('out').src = URL.createObjectURL(blob); $('result').hidden = false;
    say('exportStatus', `الفيديو جاهز، ${(blob.size / 1e6).toFixed(1)} م.ب${silent ? '. هذا المتصفح لا يرمّز الصوت، فالفيديو صامت' : ''}.`);
  } catch (e) { say('exportStatus', `تعذّر التصدير: ${e.message}`); }
  busy = false; locked.forEach((e) => { e.disabled = false; }); $('bar').hidden = true; rebuild();
}
async function save() {
  const filename = 'isharati.mp4';
  try {
    if (window.claude?.use) {
      const d = await window.claude.use('downloads');
      if (!d) return say('exportStatus', 'الحفظ غير متاح في هذا العرض. اضغط مطولاً على الفيديو لحفظه.');
      await d.save({ filename, data: saved });
    } else {
      const a = document.createElement('a'); a.href = $('out').src; a.download = filename; a.click();
    }
  } catch { say('exportStatus', 'لم يكتمل الحفظ. اضغط «حفظ الفيديو» مرة أخرى.'); }
}

// ---------- القاموس ----------
const db = new Promise((ok) => {
  try {
    const r = indexedDB.open('isharati', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('signs', { keyPath: 'key' });
    r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
  } catch { ok(null); }
});
const store = async (mode, fn) => { const d = await db; if (!d) return null; return new Promise((ok, no) => { const r = fn(d.transaction('signs', mode).objectStore('signs')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
async function addClip({ key, term, blob }) {
  let el, dur;
  if (blob.type.startsWith('image/')) { el = await load(URL.createObjectURL(blob)); dur = 1.5; }
  else { el = await makeVideo(blob); dur = Math.min(el.duration, 15); }
  assets.clips.set(key, { term, el, dur });
}
function listTerms() {
  $('terms').replaceChildren(...(assets.clips.size ? [...assets.clips].map(([key, c]) => {
    const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('span');
    s.textContent = c.term; b.textContent = 'حذف'; b.type = 'button'; b.ariaLabel = `حذف ${c.term}`;
    b.onclick = async () => { assets.clips.delete(key); await store('readwrite', (o) => o.delete(key)); listTerms(); rebuild(); };
    li.append(s, b); return li;
  }) : [Object.assign(document.createElement('li'), { className: 'empty', textContent: 'لا توجد كلمات بعد. ابدأ بالكلمات التي تتكرر في محتواك، مثل: مرحبا، شكراً.' })]));
}
$('dictForm').onsubmit = async (e) => {
  e.preventDefault();
  const term = $('term').value.trim(), key = wordKey(term), blob = $('clip').files[0];
  if (!key || !blob) return say('dictStatus', 'اكتب الكلمة بحروف واضحة واختر ملفاً.');
  if (key.split(' ').length > 4) return say('dictStatus', 'العبارة حتى أربع كلمات.');
  try {
    await addClip({ key, term, blob });
    const kept = await store('readwrite', (o) => o.put({ key, term, blob })).then((r) => r != null).catch(() => false);
    say('dictStatus', kept ? `أُضيفت «${term}».` : `أُضيفت «${term}» لهذه الجلسة فقط، فالمتصفح لم يسمح بحفظها.`);
    $('dictForm').reset(); listTerms(); rebuild();
  } catch { say('dictStatus', 'تعذّر فتح الملف. جرّب MP4 أو JPG.'); }
};

// ---------- الربط ----------
$('letters').innerHTML = Object.entries(LETTERS).map(([l, f]) => `<button type="button" data-l="${l}" aria-label="حرف ${l}"><img src="letters/${f}.jpg" alt="" loading="lazy">${l}</button>`).join('');
$('letters').onclick = (e) => { const b = e.target.closest('button'); if (b) { $('script').value += b.dataset.l; remember(); rebuild(); } };
const remember = () => { if (!media.file) try { localStorage.setItem('isharati-text', $('script').value); } catch { /* غير متاح */ } };
$('script').oninput = () => { stop(); remember(); rebuild(); };
for (const id of ['mode', 'size', 'side', 'rate']) $(id).oninput = () => { stop(); rebuild(); };
$('seek').oninput = () => { stop(); now = +$('seek').value; paint(); };
$('play').onclick = play; $('listen').onclick = listen; $('export').onclick = run; $('save').onclick = save;
$('clear').onclick = () => { clearMedia(); now = 0; rebuild(); };
$('file').onchange = () => openFile($('file').files[0]);
$('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = (e) => { e.preventDefault(); $('drop').classList.remove('over'); openFile(e.dataTransfer.files[0]); };

const setLines = (lines) => {
  $('script').value = lines.map((l) => `${stamp(l.start)} ${l.text}`).join('\n');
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
await Promise.all(Object.values(LETTERS).map(async (f) => { assets.letters[f] = await load(`letters/${f}.jpg`); }));
for (const row of (await store('readonly', (o) => o.getAll()).catch(() => null)) || []) await addClip(row).catch(() => {});
listTerms();
await Promise.race([document.fonts.load('700 40px Alexandria', 'ا'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
now = 0.4; rebuild();
