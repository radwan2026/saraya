// رسم إطار واحد: المعاينة والتصدير يستخدمان الدالة نفسها.
import { at } from './core.js';
import { letterPose, motionPose, restPose } from './avatar.js';
const FONT = 'Alexandria, "Segoe UI", Tahoma, sans-serif';

function fit(ctx, text, weight, size, max) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const w = ctx.measureText(text).width;
  if (w > max) ctx.font = `${weight} ${Math.max(10, (size * max) / w)}px ${FONT}`;
}
function contain(ctx, src, sw, sh, x, y, w, h, cover) {
  const k = (cover ? Math.max : Math.min)(w / sw, h / sh);
  const box = [x + (w - sw * k) / 2, y + (h - sh * k) / 2, sw * k, sh * k];
  if (src.sample) src.sample.draw(ctx, ...box); else ctx.drawImage(src, ...box);
}
function wrap(ctx, text, max) {
  const out = [''];
  for (const w of text.split(/\s+/)) {
    const next = out.at(-1) ? `${out.at(-1)} ${w}` : w;
    if (ctx.measureText(next).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = next;
  }
  return out;
}
/** النص الطويل يُقسم صفحات تتوالى مع تقدّم الجملة، فلا يُحذف منه شيء. */
function page(ctx, text, max, lines, piece, t) {
  const all = wrap(ctx, text, max), n = Math.ceil(all.length / lines), end = piece.src1 > piece.src0 ? piece.src1 - piece.src0 : piece.t1 - piece.t0;
  const i = Math.min(n - 1, Math.max(0, Math.floor(((t - piece.t0) / (end || 1)) * n)));
  return all.slice(i * lines, (i + 1) * lines);
}
function caption(ctx, lines, cx, bottom, f) {
  const h = f * 1.55, w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + f * 1.2, top = bottom - h * lines.length - f * 0.5;
  ctx.fillStyle = '#000000c8'; ctx.beginPath(); ctx.roundRect(cx - w / 2, top, w, bottom - top, f * 0.4); ctx.fill();
  ctx.fillStyle = '#fff'; lines.forEach((l, i) => ctx.fillText(l, cx, top + f * 0.25 + h * (i + 0.5)));
}

function panel(ctx, assets, sign, t, x, y, s, still, who) {
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, s, s, s * 0.08); ctx.clip();
  ctx.fillStyle = '#eef6f8'; ctx.fillRect(x, y, s, s);
  if (!sign && who) { ctx.fillStyle = '#d8efef'; ctx.fillRect(x, y, s, s); ctx.translate(x, y); ctx.scale(s / 1000, s / 1000); restPose(ctx, who, still ? 1 : t); }
  else if (!sign) contain(ctx, assets.mark, assets.mark.width, assets.mark.height, x + s * 0.2, y + s * 0.2, s * 0.6, s * 0.6);
  else if (who && (sign.letter >= 0 || assets.clips.get(sign.word.clip)?.motion)) {
    ctx.fillStyle = '#d8efef'; ctx.fillRect(x, y, s, s);
    ctx.translate(x, y); ctx.scale(s / 1000, s / 1000);
    if (sign.letter < 0) motionPose(ctx, who, assets.clips.get(sign.word.clip).motion, Math.max(0, t - sign.t0));
    else {
      const l = sign.word.letters[sign.letter], age = Math.max(0, t - sign.t0);
      letterPose(ctx, who, assets.hands[l.sign], l.sign, still ? 1 : t, still ? 1 : Math.min(1, age / 0.14), l.sign === 'reh' && !still ? Math.sin(age * 12) * 22 : 0);
    }
  } else if (sign.letter < 0) {
    const el = assets.clips.get(sign.word.clip)?.el;
    if (el) contain(ctx, el, el.videoWidth || el.naturalWidth, el.videoHeight || el.naturalHeight, x, y, s, s);
  } else {
    // نبضة قصيرة عند بداية كل حرف لتمييز الحرف المكرر، وحركة جانبية للراء كما في اللوحة.
    const l = sign.word.letters[sign.letter], age = Math.max(0, t - sign.t0), p = still ? 1 : Math.min(1, age / 0.14);
    const k = 0.9 + 0.1 * p, dx = l.sign === 'reh' && !still ? Math.sin(age * 12) * s * 0.03 : 0;
    ctx.translate(x + s / 2 + dx, y + s / 2); ctx.scale(k, k);
    ctx.drawImage(assets.letters[l.sign], -s / 2, -s / 2, s, s);
  }
  ctx.restore();
}

function chips(ctx, sign, cx, y, h, max) {
  if (!sign || sign.letter < 0) return;
  const ls = sign.word.letters, g = Math.min(h * 1.15, max / ls.length), w = g * 0.88, hh = Math.min(h, w * 1.1);
  let x = cx + (g * ls.length) / 2 - g;
  ls.forEach((l, i) => {
    const on = i === sign.letter;
    ctx.fillStyle = on ? '#12b5b2' : '#ffffff22';
    ctx.beginPath(); ctx.roundRect(x + (g - w) / 2, y, w, hh, hh * 0.2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `600 ${hh * 0.55}px ${FONT}`; ctx.fillText(l.ch, x + g / 2, y + hh * 0.52);
    x -= g;
  });
}

export function draw(ctx, W, H, tl, t, { mode, side, assets, video, still, who, captions = true }) {
  const { piece, sign, scene } = at(tl, t);
  ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (mode === 'pip' && video) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    contain(ctx, video, video.videoWidth, video.videoHeight, 0, 0, W, H);
    const s = Math.min(W * 0.4, H * 0.42), m = s * 0.07, f = Math.max(H * 0.026, Math.min(W * 0.04, H * 0.05));
    ctx.font = `600 ${f}px ${FONT}`;
    if (captions && scene) caption(ctx, wrap(ctx, scene.text, W * 0.84).slice(0, 3), W / 2, m + f * 0.5 + wrap(ctx, scene.text, W * 0.84).slice(0, 3).length * f * 1.55, f);
    if (captions && piece?.text) caption(ctx, page(ctx, piece.text, W - s - m * 3 - f * 1.2, 3, piece, t), side === 'right' ? (W - s - m) / 2 : (W + s + m) / 2, H - m, f);
    if (!tl.pieces.some((p) => p.signs.length)) return;
    const x = side === 'right' ? W - s - m : m, y = H - s * 1.36 - m;
    ctx.fillStyle = '#043f69'; ctx.beginPath(); ctx.roundRect(x, y, s, s * 1.36, s * 0.09); ctx.fill();
    panel(ctx, assets, sign, t, x + s * 0.03, y + s * 0.03, s * 0.94, still, who);
    if (sign) {
      ctx.fillStyle = '#fff'; fit(ctx, sign.word.text, 700, s * 0.13, s * 0.9); ctx.fillText(sign.word.text, x + s / 2, y + s * 1.08);
      chips(ctx, sign, x + s / 2, y + s * 1.18, s * 0.13, s * 0.92);
    }
    return;
  }
  const green = mode === 'green';
  ctx.fillStyle = green ? '#00b140' : '#043f69'; ctx.fillRect(0, 0, W, H);
  if (!green) { ctx.fillStyle = '#0a7f80'; if (H > W) ctx.fillRect(0, 0, W, H * 0.33); else ctx.fillRect(W * 0.72, 0, W * 0.28, H); }
  const wide = W > H, s = wide ? H * 0.8 : Math.min(W * 0.86, H * 0.6);
  const px = wide ? W - s - H * 0.1 : (W - s) / 2, py = wide ? H * 0.1 : H * 0.075;
  panel(ctx, assets, sign, t, px, py, s, still, who);
  const cx = wide ? px / 2 : W / 2, max = wide ? px * 0.84 : W * 0.88, y0 = wide ? H * 0.3 : py + s, u = wide ? H : (H - y0);
  if (green) { ctx.fillStyle = '#043f69'; ctx.beginPath(); ctx.roundRect(cx - max / 2 - 10, y0 + u * (wide ? 0 : 0.06), max + 20, u * (wide ? 0.36 : 0.5), 24); ctx.fill(); }
  if (sign) {
    ctx.fillStyle = '#fff'; fit(ctx, sign.word.text, 700, Math.min(u * 0.18, W * 0.1), max);
    ctx.fillText(sign.word.text, cx, y0 + u * (wide ? 0.1 : 0.2));
    chips(ctx, sign, cx, y0 + u * (wide ? 0.21 : 0.35), Math.min(u * 0.16, W * 0.085), max);
  }
  if (captions && piece?.text && !green) {
    const f = Math.min(W, H) * 0.044;
    ctx.fillStyle = '#eefafa'; ctx.font = `600 ${f}px ${FONT}`;
    page(ctx, piece.text, max, 3, piece, t).forEach((l, i) => ctx.fillText(l, cx, y0 + u * (wide ? 0.42 : 0.66) + i * f * 1.6));
  }
}
