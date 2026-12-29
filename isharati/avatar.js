// الشخصية الكرتونية. الحروف: يد مرسومة من حدود صور اللوحة. الكلمات: حركة مستخرجة من مقطع حقيقي (motion.js).
// كل الرسم في مربع 1000×1000.

// موضع المعصم في كل صورة يد: [x, y, اتجاه الساعد x, y, العرض]
export const WRIST = {
  jeem: [0.489, 1.0, -0.229, 0.973, 0.304],
  theh: [0.466, 1.0, -0.262, 0.965, 0.388],
  teh: [0.482, 1.0, -0.306, 0.952, 0.386],
  beh: [0.54, 1.0, -0.324, 0.946, 0.358],
  alef: [0.529, 1.0, -0.256, 0.967, 0.278],
  reh: [0.398, 1.0, -0.394, 0.919, 0.274],
  thal: [0.324, 1.0, -0.148, 0.989, 0.24],
  dal: [0.328, 1.0, -0.196, 0.981, 0.252],
  khah: [0.43, 1.0, -0.1, 0.995, 0.343],
  hah: [0.465, 1.0, -0.196, 0.981, 0.354],
  dad: [0.63, 1.0, -0.107, 0.994, 0.279],
  sad: [0.573, 1.0, -0.071, 0.997, 0.326],
  sheen: [0.506, 1.0, -0.085, 0.996, 0.302],
  seen: [0.506, 1.0, -0.078, 0.997, 0.292],
  zain: [0.368, 1.0, -0.262, 0.965, 0.291],
  feh: [0.583, 1.0, 0.189, 0.982, 0.333],
  ghain: [1.0, 0.711, 0.874, 0.487, 0.435],
  ain: [1.0, 0.679, 0.789, 0.614, 0.482],
  zah: [0.493, 1.0, -0.05, 0.999, 0.262],
  tah: [0.463, 1.0, -0.071, 0.997, 0.267],
  noon: [0.321, 1.0, -0.514, 0.857, 0.292],
  meem: [0.569, 1.0, 0.134, 0.991, 0.333],
  lam: [0.646, 1.0, 0.383, 0.924, 0.333],
  kaf: [0.57, 1.0, 0.348, 0.937, 0.353],
  qaf: [0.564, 1.0, 0.1, 0.995, 0.361],
  lamalef: [0.571, 1.0, 0.064, 0.998, 0.326],
  tehmarbuta: [0.426, 1.0, -0.203, 0.979, 0.371],
  yeh: [0.577, 1.0, -0.036, 0.999, 0.273],
  waw: [0.0, 0.498, -0.811, 0.585, 0.259],
  heh: [0.487, 1.0, 0.014, 1.0, 0.332],
};
const SKIN = '#f6c4a0', LINE = '#6e3628', SHADE = '#e8ac88', NAVY = '#043f69', TEAL = '#0aa5a3';

function limb(ctx, pts, w, color) {
  ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
}
function oval(ctx, x, y, rx, ry, color, rot = 0) { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, 7); ctx.fill(); }

function torso(ctx, L, R, cx) {
  const y = (L[1] + R[1]) / 2, w = Math.abs(L[0] - R[0]) / 2;
  ctx.fillStyle = NAVY; ctx.beginPath();
  ctx.moveTo(cx - w * 1.02, 1010); ctx.lineTo(cx - w * 1.22, y + 30);
  ctx.quadraticCurveTo(cx - w * 1.15, y - 40, cx - w * 0.4, y - 78); ctx.lineTo(cx + w * 0.4, y - 78);
  ctx.quadraticCurveTo(cx + w * 1.15, y - 40, cx + w * 1.22, y + 30); ctx.lineTo(cx + w * 1.02, 1010); ctx.fill();
}

function head(ctx, who, x, y, k, f, t) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(f.tilt || 0); ctx.scale(k, k);
  const girl = who === 'girl';
  if (girl) {
    oval(ctx, 0, -8, 152, 172, TEAL);
    ctx.fillStyle = TEAL; ctx.beginPath(); ctx.moveTo(-140, 50); ctx.quadraticCurveTo(-165, 210, -120, 262); ctx.quadraticCurveTo(0, 330, 120, 262); ctx.quadraticCurveTo(165, 210, 140, 50); ctx.fill();
    ctx.strokeStyle = '#078583'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-96, 128); ctx.quadraticCurveTo(-10, 215, 106, 176); ctx.moveTo(-104, 176); ctx.quadraticCurveTo(-20, 262, 92, 236); ctx.stroke();
  } else {
    ctx.fillStyle = SHADE; ctx.fillRect(-46, 90, 92, 120); oval(ctx, 0, 208, 62, 30, SHADE);
    oval(ctx, -122, 12, 24, 32, SHADE); oval(ctx, 122, 12, 24, 32, SHADE);
  }
  oval(ctx, 0, 0, girl ? 112 : 122, girl ? 134 : 142, SKIN);
  if (!girl) {
    ctx.fillStyle = '#2b1d1a'; ctx.beginPath(); ctx.moveTo(-128, -8);
    ctx.bezierCurveTo(-168, -190, 160, -214, 130, -8); ctx.quadraticCurveTo(116, -74, 62, -92); ctx.quadraticCurveTo(-20, -56, -92, -88); ctx.quadraticCurveTo(-116, -62, -128, -8); ctx.fill();
  }
  const blink = f.blink ?? ((t % 3.6) < 0.13 ? 0.1 : 1), brow = (f.brow || 0) * 26;
  for (const s of [-1, 1]) {
    oval(ctx, s * 46, 2, 21, 25 * blink, '#fff'); oval(ctx, s * 46, 4, 13, 16 * blink, '#2b1d1a'); oval(ctx, s * 46 + 5, -2, 4.5, 5 * blink, '#fff');
    ctx.strokeStyle = '#2b1d1a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s * 24, -40 - brow); ctx.quadraticCurveTo(s * 48, -54 - brow, s * 72, -38 - brow); ctx.stroke();
    oval(ctx, s * 72, 48, 19, 12, '#f0a58a');
  }
  ctx.strokeStyle = '#d18e6c'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-2, 22); ctx.quadraticCurveTo(12, 44, -6, 46); ctx.stroke();
  const open = f.mouth || 0;
  if (open > 0.12) { oval(ctx, 0, 84, 30, 8 + open * 34, '#7c2f2c'); oval(ctx, 0, 84 + open * 22, 17, 4 + open * 8, '#e2807a'); }
  else { ctx.strokeStyle = '#8c3f34'; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(-32, 76); ctx.quadraticCurveTo(0, 104, 32, 76); ctx.stroke(); }
  ctx.restore();
}

function sleeve(ctx, shoulder, elbow, wrist, w = 92) {
  limb(ctx, [shoulder, elbow, wrist], w + 12, '#0c6396'); limb(ctx, [shoulder, elbow, wrist], w, NAVY);
  const dx = elbow[0] - wrist[0], dy = elbow[1] - wrist[1], d = Math.hypot(dx, dy) || 1;
  limb(ctx, [wrist, [wrist[0] + (dx / d) * 14, wrist[1] + (dy / d) * 14]], w + 6, TEAL);
}

/** حرف من لوحة الحروف. p: تقدّم ظهور الحرف 0..1، sway: إزاحة أفقية (الراء). */
export function letterPose(ctx, who, img, sign, t, p, sway) {
  const cx = 290, L = [cx + 160, 650], R = [cx - 160, 650], H = 480, [wx, wy, vx, vy, ww] = WRIST[sign];
  const x = (vx > 0.7 ? 405 : vx < -0.7 ? 520 : 500) + sway, y = (vx < -0.7 ? 260 : 130) + (1 - p) * 26;
  torso(ctx, L, R, cx);
  sleeve(ctx, R, [cx - 205, 860], [cx - 170, 1090]);
  head(ctx, who, cx, 330, 1, {}, t);
  const w = [x + wx * H, y + wy * H], reach = Math.abs(vx) > 0.7 ? 140 : 210, e = [w[0] + vx * reach, w[1] + vy * reach];
  sleeve(ctx, L, e, [w[0] + vx * 60, w[1] + vy * 60]);
  ctx.drawImage(img, x, y, H, H);
  // كمّ يغطي حافة القص في الصورة، بعرض الساعد فيها.
  const width = Math.min(190, Math.max(112, ww * H + 26)), at = (d, k) => [[w[0] + vx * d - vy * k, w[1] + vy * d + vx * k], [w[0] + vx * d + vy * k, w[1] + vy * d - vx * k]];
  const [a, b] = at(-26, width / 2), [c, d] = at(34, width / 2), [m, n] = at(110, 48);
  const quad = (q, color) => { ctx.fillStyle = ctx.strokeStyle = color; ctx.lineWidth = 12; ctx.lineJoin = 'round'; ctx.beginPath(); q.forEach(([X, Y], i) => (i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  quad([c, d, n, m], NAVY); quad([a, b, d, c], TEAL);
}

/** وقفة الانتظار بين الإشارات. */
export function restPose(ctx, who, t) {
  const y = 560 + Math.sin(t * 1.6) * 3, L = [660, y], R = [340, y];
  torso(ctx, L, R, 500);
  sleeve(ctx, R, [292, 800], [330, 1090]); sleeve(ctx, L, [708, 800], [670, 1090]);
  head(ctx, who, 500, y - 320, 1, {}, t);
}

const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
function hand(ctx, h) {
  const size = Math.max(Math.hypot(h[5][0] - h[17][0], h[5][1] - h[17][1]), Math.hypot(h[0][0] - h[9][0], h[0][1] - h[9][1]) * 0.62), w = size * 0.33;
  const z = (ids) => ids.reduce((a, i) => a + h[i][2], 0) / ids.length;
  const palm = { z: z([0, 5, 9, 13, 17]), go() {
    const path = () => { ctx.beginPath(); [0, 1, 2, 5, 9, 13, 17].forEach((i, n) => (n ? ctx.lineTo(h[i][0], h[i][1]) : ctx.moveTo(h[i][0], h[i][1]))); ctx.closePath(); };
    ctx.lineJoin = 'round'; path(); ctx.strokeStyle = LINE; ctx.lineWidth = w + 9; ctx.stroke(); ctx.strokeStyle = ctx.fillStyle = SKIN; ctx.lineWidth = w; ctx.stroke(); ctx.fill();
  } };
  const parts = FINGERS.map((ids, n) => ({ z: z(ids.slice(1)), go() {
    const pts = ids.map((i) => h[i]), k = n === 4 ? 0.84 : n ? 0.95 : 1.05;
    limb(ctx, pts, w * k + 9, LINE); limb(ctx, pts, w * k, SKIN);
    // وصلة بلا حدّ بين الإصبع والكف حين يكون الإصبع أمامها
    if (this.z <= palm.z) limb(ctx, [pts[0], [pts[0][0] + (h[0][0] - pts[0][0]) * 0.18, pts[0][1] + (h[0][1] - pts[0][1]) * 0.18]], w * k - 1, SKIN);
  } }));
  [...parts, palm].sort((a, b) => b.z - a.z).forEach((q) => q.go());
}

const mix = (a, b, k) => (a && b ? a.map((v, i) => (Array.isArray(v) ? mix(v, b[i], k) : v + (b[i] - v) * k)) : k < 0.5 ? a : b);
/** إطار الحركة عند الزمن t مع استيفاء بين الإطارات. */
export function frameAt(motion, t) {
  const n = motion.frames.length, q = Math.min(n - 1, Math.max(0, t * motion.fps)), i = Math.floor(q), k = q - i;
  const a = motion.frames[i], b = motion.frames[Math.min(n - 1, i + 1)];
  return { p: mix(a.p, b.p, k), l: mix(a.l, b.l, k), r: mix(a.r, b.r, k), f: mix(a.f, b.f, k) };
}

/** كلمة من القاموس بحركة مستخرجة. الإحداثيات: الأصل منتصف الكتفين، والوحدة عرض الكتفين. */
export function motionPose(ctx, who, motion, t) {
  const f = frameAt(motion, t), U = 270, at = ([x, y, z = 0]) => [500 + x * U, 500 + y * U, z * U];
  const [Ls, Rs, Le, Re, Lw, Rw, nose] = f.p.map(at), [mouth, brow, tilt, blink] = f.f;
  torso(ctx, Ls, Rs, (Ls[0] + Rs[0]) / 2);
  head(ctx, who, nose[0], nose[1] - 12, 0.72, { mouth, brow, tilt, blink }, t);
  const arm = (s, e, w, pts) => {
    const h = pts?.map(at), end = h ? h[0] : w, d = Math.hypot(e[0] - end[0], e[1] - end[1]) || 1, back = Math.min(0.5, 30 / d);
    sleeve(ctx, s, e, [end[0] + (e[0] - end[0]) * back, end[1] + (e[1] - end[1]) * back], 78);
    if (h) hand(ctx, h); else oval(ctx, end[0], end[1], 36, 36, SKIN);
  };
  arm(Rs, Re, Rw, f.r); arm(Ls, Le, Lw, f.l);
}
