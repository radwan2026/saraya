// شريط المونتاج: يعرض المصدر كاملاً، وعليه المقاطع المحفوظة وجمل الإشارة.
import { formatLine, splitCut, trimCut, stamp } from './core.js';
const $ = (id) => document.getElementById(id);

export function createEditor({ isBusy, getLines, setLines, onSeek, onCuts }) {
  let cuts = [], dur = 1, audio = null, sel = -1, pos = 0, past = [], future = [], shown = [];
  const pct = (t) => `${(t / dur) * 100}%`;
  const timeAt = (e) => { const r = $('tl').getBoundingClientRect(); return Math.min(dur, Math.max(0, ((e.clientX - r.left) / r.width) * dur)); };
  const snap = () => ({ cuts, lines: $('script').value });
  const mark = (s = snap()) => { past.push(s); if (past.length > 100) past.shift(); future = []; };
  const buttons = () => { $('undo').disabled = !past.length; $('redo').disabled = !future.length; $('del').disabled = sel < 0 || cuts.length < 2; };
  const travel = (from, to) => { if (!from.length || isBusy()) return; to.push(snap()); const s = from.pop(); cuts = s.cuts; $('script').value = s.lines; sel = -1; onCuts(); };

  function wave() {
    const c = $('wave'), w = Math.min(8000, Math.round($('tl').clientWidth * Math.min(2, devicePixelRatio)));
    if (!w) return;
    c.width = w; c.height = 168;
    const g = c.getContext('2d'); g.fillStyle = '#4fc3c1';
    if (!audio) return;
    const d = audio.getChannelData(0), n = d.length / w, step = Math.max(1, Math.floor(n / 60));
    for (let x = 0; x < w; x++) {
      let m = 0;
      for (let i = Math.floor(x * n); i < (x + 1) * n; i += step) m = Math.max(m, Math.abs(d[i]));
      const h = Math.max(2, Math.min(1, m) * 150); g.fillRect(x, 84 - h / 2, 1, h);
    }
  }
  function clips() {
    const el = $('clips'); el.replaceChildren();
    let last = 0;
    const box = (cls, a, b) => { const d = document.createElement('div'); d.className = cls; d.style.left = pct(a); d.style.width = pct(b - a); el.append(d); return d; };
    cuts.forEach((k, i) => {
      if (k.a > last + 0.01) box('gone', last, k.a);
      const d = box(`clip${i === sel ? ' on' : ''}`, k.a, k.b); d.dataset.i = i;
      d.innerHTML = '<i data-e="a"></i><i data-e="b"></i>';
      last = k.b;
    });
    if (last < dur - 0.01) box('gone', last, dur);
  }
  function render(lines) {
    clips(); buttons();
    // الأوقات الناقصة تُملأ بالطريقة نفسها التي يعمل بها الخط الزمني.
    let last = 0, c = 0;
    const none = lines.every((l) => l.scene || l.start == null), total = lines.reduce((a, l) => a + l.text.length, 0) || 1;
    shown = lines.map((l) => { const start = l.scene && l.start != null ? l.start : none ? (c / total) * dur : (last = l.start ?? last); c += l.text.length; return { ...l, start }; })
      .sort((a, b) => a.start - b.start);
    $('lines').replaceChildren(...shown.filter((l) => l.start < dur).map((l, i, all) => {
      const s = document.createElement('span'); s.textContent = l.text; s.title = formatLine(l); if (l.scene) s.className = 'scene'; s.dataset.i = i;
      s.style.left = pct(l.start); s.style.width = pct((all[i + 1]?.start ?? dur) - l.start); return s;
    }));
  }

  // السحب: طرف مقطع، أو جملة إشارة، أو تحريك المؤشر.
  $('tl').addEventListener('pointerdown', (e) => {
    if (isBusy() || e.button) return;
    const edge = e.target.dataset.e, span = e.target.closest('#lines span'), clip = e.target.closest('.clip');
    const before = snap(), x0 = e.clientX, t0 = timeAt(e);
    let moved = false;
    const i = edge ? +clip.dataset.i : span ? +span.dataset.i : -1, base = span && shown[i].start;
    const move = (ev) => {
      if (Math.abs(ev.clientX - x0) > 4) moved = true;
      if (!moved) return;
      const t = timeAt(ev);
      if (edge) { cuts = trimCut(cuts, i, edge, t, dur); clips(); say(`${stamp(cuts[i].a)} إلى ${stamp(cuts[i].b)}`); }
      else if (span) { shown[i].start = Math.min(dur - 0.1, Math.max(0, base + t - t0)); span.style.left = pct(shown[i].start); say(`وقت الجملة ${stamp(shown[i].start)}`); }
      else onSeek(t);
    };
    const drop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
    const cancel = () => { drop(); cuts = before.cuts; render(getLines()); };
    const up = () => {
      drop();
      if (moved && edge) { mark(before); onCuts(); }
      else if (moved && span) { mark(before); setLines([...shown].sort((a, b) => a.start - b.start)); }
      else if (!moved) { sel = clip ? +clip.dataset.i : -1; onSeek(span ? base : t0); clips(); buttons(); }
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
  });
  const say = (t) => { $('editNote').textContent = t; };

  function split() {
    const next = splitCut(cuts, pos);
    if (next.length === cuts.length) return say('حرّك المؤشر إلى داخل مقطع، بعيداً عن طرفيه، ثم قص.');
    mark(); cuts = next; sel = cuts.findIndex((c) => c.a === pos); onCuts(); say(`قُص المقطع عند ${stamp(pos)}. اختر الجزء الذي لا تريده ثم احذفه.`);
  }
  function del() {
    if (sel < 0 || cuts.length < 2) return say('قص المقطع أولاً، ثم اختر الجزء الذي تريد حذفه.');
    mark(); cuts = cuts.filter((_, i) => i !== sel); sel = -1; onCuts(); say('حُذف المقطع. يمكنك التراجع.');
  }
  $('split').onclick = split; $('del').onclick = del;
  $('undo').onclick = () => travel(past, future); $('redo').onclick = () => travel(future, past);
  $('reset').onclick = () => { mark(); cuts = [{ a: 0, b: dur }]; sel = -1; onCuts(); say('عاد المقطع كاملاً. النص لم يتغير.'); };
  $('tlScroll').onkeydown = (e) => {
    if (isBusy()) return;
    const k = e.code, mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'KeyZ') (e.shiftKey ? $('redo') : $('undo')).click();
    else if (mod) return;
    else if (k === 'KeyS') split();
    else if (k === 'Delete' || k === 'Backspace') del();
    else if (k === 'ArrowLeft' || k === 'ArrowRight') onSeek(Math.min(dur, Math.max(0, pos + (k === 'ArrowLeft' ? -0.1 : 0.1))));
    else return;
    e.preventDefault();
  };
  $('zoom').oninput = () => { $('tl').style.width = `${$('zoom').value * 100}%`; wave(); $('tlScroll').scrollLeft = (pos / dur) * $('tl').clientWidth - $('tlScroll').clientWidth / 2; };
  $('insertForm').onsubmit = (e) => {
    e.preventDefault();
    const text = $('insertText').value.trim();
    if (!text || isBusy()) return;
    mark();
    const start = Math.min(pos, dur - 0.1);
    setLines([...shown, { start, text }].sort((a, b) => a.start - b.start));
    $('insertText').value = ''; say(`أُدرجت الإشارة عند ${stamp(start)}.`);
  };
  new ResizeObserver(() => wave()).observe($('tlScroll'));

  return {
    get cuts() { return cuts; },
    open(m) { dur = m.duration; audio = m.audio; cuts = [{ a: 0, b: dur }]; past = []; future = []; sel = -1; pos = 0; wave(); },
    render,
    head(src) { pos = src; $('head').style.left = pct(src); $('insertAt').textContent = stamp(src); },
  };
}
