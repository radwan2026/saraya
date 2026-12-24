const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

/* ===== الخلفية: خطوط باركود يعبرها شعاع الماسح، وما يمر عليه يظهر سعره ===== */
const PERIOD = 7000; // مدة عبور الشعاع
const flies = $$('.fly');
const fields = $$('.field').map((el) => ({ el, canvas: el.querySelector('canvas'), seen: false }));
let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let frame = 0;

function resize(f) {
  const ratio = Math.min(devicePixelRatio || 1, 1.5);
  f.w = f.el.clientWidth;
  f.h = f.el.clientHeight;
  f.canvas.width = f.w * ratio;
  f.canvas.height = f.h * ratio;
  f.ctx = f.canvas.getContext('2d');
  f.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  // عرض الخطوط ثابت لكل قسم حتى لا تتغير عند تغيير المقاس
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  f.bars = [];
  for (let x = 0; x < f.w + 420;) {
    const w = [3, 5, 9, 16][Math.floor(next() * 4)];
    f.bars.push([x, w]);
    x += w + [7, 11, 18, 30][Math.floor(next() * 4)];
  }
  f.span = f.bars.at(-1)[0] + 40;
}

function draw(f, time) {
  const { ctx, w, h } = f;
  const power = f === fields[0] ? 1 : 0.45; // أهدأ خلف النصوص الطويلة
  const lean = h * 0.16; // ميل خطوط الشعار
  const beam = still ? w * 0.36 : w * 1.12 - ((time % PERIOD) / PERIOD) * w * 1.24;
  ctx.clearRect(0, 0, w, h);
  const glow = ctx.createLinearGradient(beam - 260, 0, beam + 260, 0);
  glow.addColorStop(0, '#46c80000');
  glow.addColorStop(0.5, `rgba(70, 200, 0, ${0.22 * power})`);
  glow.addColorStop(1, '#46c80000');
  ctx.fillStyle = glow;
  ctx.fillRect(beam - 260, 0, 520, h);
  const drift = still ? 0 : (time / 90) % f.span;
  for (const [x0, bw] of f.bars) {
    const x = ((x0 + drift) % f.span) - 40;
    const near = Math.max(0, 1 - Math.abs(x + lean / 2 - beam) / 230);
    ctx.fillStyle = near ? `rgba(${90 + near * 40}, ${170 + near * 80}, ${200 - near * 130}, ${0.07 + near * 0.3 * power})` : 'rgba(90, 170, 220, .07)';
    ctx.beginPath();
    ctx.moveTo(x + lean, 0);
    ctx.lineTo(x + lean + bw, 0);
    ctx.lineTo(x + bw, h);
    ctx.lineTo(x, h);
    ctx.fill();
  }
  ctx.strokeStyle = `rgba(182, 255, 138, ${power})`;
  ctx.lineWidth = 2;
  ctx.shadowColor = '#46c800';
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(beam + lean / 2, 0);
  ctx.lineTo(beam - lean / 2, h);
  ctx.stroke();
  ctx.shadowBlur = 0;
  if (f === fields[0]) {
    const box = f.canvas.getBoundingClientRect();
    for (const fly of flies) {
      const r = fly.getBoundingClientRect();
      const at = beam + lean * (0.5 - (r.top + r.height / 2 - box.top) / h);
      const passed = r.left + r.width / 2 - box.left - at; // الشعاع يتحرك من اليمين إلى اليسار
      fly.classList.toggle('lit', still || (passed > -20 && passed < w * 0.3));
    }
  }
}

function loop(time) {
  for (const f of fields) if (f.seen) draw(f, time);
  frame = still || !fields.some((f) => f.seen) ? 0 : requestAnimationFrame(loop);
}
const start = () => { frame ||= requestAnimationFrame(loop); };

function setStill(value) {
  still = value;
  document.body.classList.toggle('still', still);
  $('#motion').setAttribute('aria-pressed', still);
  $('#motion').textContent = still ? 'شغّل الحركة' : 'أوقف الحركة';
  start();
}
const sizes = new ResizeObserver((entries) => {
  for (const e of entries) resize(fields.find((f) => f.el === e.target));
  start();
});
const views = new IntersectionObserver((entries) => {
  for (const e of entries) fields.find((f) => f.el === e.target).seen = e.isIntersecting;
  start();
});
for (const f of fields) {
  resize(f);
  sizes.observe(f.el);
  views.observe(f.el);
}
$('#motion').onclick = () => setStill(!still);
setStill(still);

/* ===== شاشات المتسوق ===== */
const tabs = $$('[role=tab]');
const screens = $$('.phone img');
function select(i) {
  tabs.forEach((t, n) => {
    t.setAttribute('aria-selected', n === i);
    t.tabIndex = n === i ? 0 : -1;
  });
  screens.forEach((s, n) => s.classList.toggle('on', n === i));
  $('#phone').setAttribute('aria-labelledby', tabs[i].id);
}
tabs.forEach((t, i) => {
  t.onclick = () => select(i);
  t.onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowLeft: 1, ArrowUp: -1, ArrowRight: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const n = (i + step + tabs.length) % tabs.length;
    select(n);
    tabs[n].focus();
  };
});

/* ===== رمز السوق ورقم التواصل من الإعدادات ===== */
const load = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(path);
  return res.json();
};
load('/api/qr').then(({ svg }) => {
  $('#qr').innerHTML = svg;
  for (const el of $$('.with-qr')) el.hidden = false;
}).catch(() => {}); // دون الرمز يبقى زر المسح
load('/api/config').then(({ contactWhatsapp }) => {
  if (!contactWhatsapp) return;
  const text = encodeURIComponent('مرحبًا، أريد تشغيل سعّرلي في سوقي.');
  for (const a of $$('[data-contact]')) {
    a.href = `https://wa.me/${String(contactWhatsapp).replace(/\D/g, '')}?text=${text}`;
    a.hidden = false;
  }
}).catch(() => {});
