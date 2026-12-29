// يحوّل مقطع إشارة إلى حركة مفاصل للشخصية. يعمل داخل المتصفح (MediaPipe Holistic).
import { seek } from './export.js';
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21', FPS = 15;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task';
let engine = null, clock = 0;

async function init(say) {
  say('ننزّل محرّك الحركة، نحو 23 م.ب…');
  const local = await fetch('model/files.json').then((r) => (r.ok ? r.json() : null)).then((j) => j?.motion).catch(() => null);
  const lib = await import(local ? new URL(`model/${local.lib}`, document.baseURI).href : `${CDN}/vision_bundle.mjs`);
  const files = local ? { wasmLoaderPath: new URL(`model/${local.loader}`, document.baseURI).href, wasmBinaryPath: new URL(`model/${local.wasm}`, document.baseURI).href } : await lib.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const model = new Uint8Array(await (await fetch(local ? `model/${local.model}` : MODEL)).arrayBuffer());
  return lib.HolisticLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'VIDEO' });
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** يملأ الفجوات القصيرة (حتى max إطار) بين ظهورين لليد، ويترك الطويلة فارغة. */
export function fillGaps(list, max = 6) {
  const out = [...list];
  for (let i = 0; i < out.length; i++) {
    if (out[i] || !out[i - 1]) continue;
    let j = i; while (j < out.length && !list[j]) j++;
    if (j < out.length && j - i <= max) {
      const a = out[i - 1], b = list[j], n = j - i + 1;
      for (let k = i; k < j; k++) out[k] = a.map((p, q) => p.map((v, c) => v + ((b[q][c] - v) * (k - i + 1)) / n));
    }
    i = j;
  }
  return out;
}
/** تنعيم خفيف يزيل الرجفة ولا يمحو الحركة. */
export const smooth = (list) => list.map((p, i) => (p && list[i - 1] && list[i + 1] ? p.map((q, k) => q.map((v, c) => v * 0.5 + (list[i - 1][k][c] + list[i + 1][k][c]) * 0.25)) : p));

/** raw: [{ pose, l, r, face }] بإحداثيات مصححة النسبة ← حركة بوحدة عرض الكتفين. */
export function normalize(raw, fps) {
  const seen = raw.filter((f) => f.pose);
  if (!seen.length) return null;
  const unit = median(seen.map((f) => dist(f.pose[11], f.pose[12]))) || 1;
  const ox = median(seen.map((f) => (f.pose[11][0] + f.pose[12][0]) / 2)), oy = median(seen.map((f) => (f.pose[11][1] + f.pose[12][1]) / 2));
  const n = (p) => [(p[0] - ox) / unit, (p[1] - oy) / unit, (p[2] || 0) / unit];
  let last = seen[0].pose;
  const poses = smooth(raw.map((f) => { last = f.pose || last; return [11, 12, 13, 14, 15, 16, 0].map((i) => n(last[i])); }));
  const side = (k) => smooth(fillGaps(raw.map((f) => (f[k] ? f[k].map(n) : null))));
  const l = side('l'), r = side('r');
  const browOf = (F) => (dist(F[105], F[159]) + dist(F[334], F[386])) / 2 / dist(F[10], F[152]);
  const rest = median(raw.filter((f) => f.face).map((f) => browOf(f.face)).concat(raw.some((f) => f.face) ? [] : [0]));
  let face = [0, 0, 0, 1];
  const round = (p) => p && p.map((q) => q.map((v) => Math.round(v * 1e3) / 1e3));
  const frames = raw.map((f, i) => {
    if (f.face) {
      const F = f.face, h = dist(F[10], F[152]);
      face = [Math.min(1, Math.max(0, (dist(F[13], F[14]) / h) * 5)), Math.max(-1, Math.min(1, (browOf(F) - rest) * 18)), Math.atan2(F[263][1] - F[33][1], F[263][0] - F[33][0]), Math.min(1, (dist(F[159], F[145]) / h) * 22)];
    }
    return { p: round(poses[i]), l: round(l[i]), r: round(r[i]), f: face.map((v) => Math.round(v * 100) / 100) };
  });
  const hands = raw.filter((_, i) => l[i] || r[i]).length / raw.length;
  return { fps, frames, hands };
}

export async function capture(el, dur, say) {
  try { engine ??= await init(say); } catch (e) { engine = null; throw new Error('تعذّر تشغيل محرّك الحركة في هذا المتصفح', { cause: e }); }
  const video = el.tagName === 'VIDEO', w = el.videoWidth || el.naturalWidth, h = el.videoHeight || el.naturalHeight, k = Math.min(1, 640 / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true }), raw = [], n = video ? Math.max(1, Math.floor(dur * FPS)) : 1;
  const pts = (list) => (list?.[0]?.length ? list[0].map((p) => [p.x * c.width, p.y * c.height, p.z * c.width]) : null);
  clock += 1000;
  for (let i = 0; i < n; i++) {
    if (video) await seek(el, i / FPS);
    g.drawImage(el, 0, 0, c.width, c.height);
    clock += 1000 / FPS;
    const r = engine.detectForVideo(c, clock);
    raw.push({ pose: pts(r.poseLandmarks), l: pts(r.leftHandLandmarks), r: pts(r.rightHandLandmarks), face: pts(r.faceLandmarks) });
    if (i % 3 === 0) { say(`نقرأ الحركة: ${Math.round((i / n) * 100)}٪`); await new Promise((ok) => setTimeout(ok)); }
  }
  const m = normalize(raw, FPS);
  if (!m || !m.hands) throw new Error('لم نجد شخصاً ويديه بوضوح في المقطع');
  return m;
}
