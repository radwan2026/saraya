const $ = (id) => document.getElementById(id);
// محل مشترك على ‎/s/<الرابط>‎، أو سوق المنصة على الجذر. لكل محل سلة وأسعار منفصلة في الهاتف
const BASE = /^\/s\/[a-z0-9-]+/.exec(location.pathname)?.[0] ?? '';
if (BASE) document.querySelector('link[rel=manifest]').href = `${BASE}/manifest.webmanifest`;
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(BASE + key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(BASE + key, JSON.stringify(value)); } catch { /* التخزين ممتلئ أو محظور */ }
  },
};

let config = store.get('config', { storeName: '', currency: '', decimals: 2 });
let cart = store.get('cart', []); // [{ product, qty }]
let budget = store.get('budget', 0);
let cache = store.get('prices', {}); // آخر الأسعار المعروفة، للعمل دون إنترنت

/** ينشئ عنصرًا. النصوص تُضاف كنص دائمًا، فلا تُنفَّذ أسماء المنتجات كـ HTML */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in node ? (node[k] = v) : node.setAttribute(k, v);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const amount = (minor) => (minor / 10 ** config.decimals).toLocaleString('en-US', {
  minimumFractionDigits: config.decimals, maximumFractionDigits: config.decimals,
});
const num = (text) => el('bdi', { className: 'num' }, text);
const money = (minor) => el('span', {}, num(amount(minor)), ` ${config.currency}`);
const day = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'long' });
const when = (iso) => new Date(iso).toLocaleString('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });

function toMinor(text) {
  const s = text.trim().replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[٫,]/, '.');
  if (!/^\d{1,9}(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 10 ** config.decimals);
}

async function api(path, body) {
  const res = await fetch(BASE + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status, data });
  return data;
}

// ---------- البحث عن السعر ----------
let lookupId = 0;
async function lookup(code) {
  const id = ++lookupId;
  try {
    const { product, related, updatedAt } = await api(`/api/product/${encodeURIComponent(code)}`);
    cache[product.code] = { product, updatedAt };
    const keys = Object.keys(cache);
    if (keys.length > 500) delete cache[keys[0]];
    store.set('prices', cache);
    if (id === lookupId) showProduct(product, updatedAt, false, related);
  } catch (e) {
    if (id !== lookupId) return;
    if (e.status === 404) {
      delete cache[code];
      store.set('prices', cache);
      showMessage('هذا المنتج غير مسجّل', e.data.looksValid
        ? `لا يوجد سعر للباركود ${code}. أبلغنا إدارة السوق تلقائيًا، واسأل أحد الموظفين عن سعره.`
        : `لا يوجد سعر للرقم ${code}. تأكد من كتابته كاملًا كما يظهر تحت الباركود.`);
    } else if (e.status) showMessage('تعذّر عرض السعر', e.message);
    else if (cache[code]) showProduct(cache[code].product, cache[code].updatedAt, true);
    else showMessage('لا يوجد اتصال', 'اتصل بالإنترنت أو بشبكة السوق ثم امسح المنتج مرة أخرى.');
  }
}

function showMessage(title, text) {
  $('result').replaceChildren(el('div', { className: 'message' }, el('h2', {}, title), el('p', {}, text)));
}

const GLYPH = '<svg viewBox="0 0 60 40"><path d="M0 0h6v40H0zM11 0h3v40h-3zM19 0h9v40h-9zM33 0h3v40h-3zM41 0h6v40h-6zM52 0h8v40h-8z"/></svg>';
function picture(p) {
  if (p.image?.startsWith('up:')) return el('div', { className: 'pic photo' }, el('img', { src: `${BASE}/api/image/${p.image.slice(3)}`, alt: '', loading: 'lazy' }));
  if (/^https:\/\//.test(p.image)) return el('div', { className: 'pic' }, el('img', { src: p.image, alt: '', loading: 'lazy' }));
  if (p.image && p.image.length <= 8) return el('div', { className: 'pic', ariaHidden: 'true' }, p.image);
  return el('div', { className: 'pic', innerHTML: GLYPH });
}

const slant = (...text) => el('span', { className: 'slant' }, el('span', {}, ...text));

function addToCart(p, qty, button) {
  const line = cart.find((l) => l.product.code === p.code);
  // كل ملصق ميزان قطعة مستقلة، لكن قد تتطابق قطعتان في الوزن
  if (line) Object.assign(line, { product: p, qty: Math.min(99, line.qty + qty) });
  else cart.push({ product: p, qty });
  saveCart();
  const label = button.textContent;
  button.textContent = 'أُضيف إلى السلة';
  button.disabled = true;
  setTimeout(() => { button.textContent = label; button.disabled = false; }, 1200);
}

async function share(text) {
  const url = location.origin + BASE;
  if (navigator.share) {
    await navigator.share({ text, url }).catch(() => {}); // أغلق المستخدم نافذة المشاركة
  } else open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener');
}

function stepper(qty, onChange, min = 1) {
  const out = el('output', {}, String(qty));
  const step = (d) => () => {
    const next = Math.min(99, qty + d);
    if (next < min) return;
    out.textContent = qty = next;
    onChange(qty);
  };
  return el('div', { className: 'stepper' },
    el('button', { type: 'button', ariaLabel: 'إنقاص الكمية', onclick: step(-1) }, '−'), out,
    el('button', { type: 'button', ariaLabel: 'زيادة الكمية', onclick: step(1) }, '+'));
}

function showProduct(p, updatedAt, offline, related = []) {
  let qty = 1;
  const perKg = p.sold === 'per-kg';
  const detail = p.sold === 'weighed' && p.grams
    ? el('p', {}, num((p.grams / 1000).toFixed(3)), ' كجم × ', money(p.unitPrice))
    : p.category && el('p', {}, p.category);

  const saving = p.regularPrice - p.price;
  const canReport = !offline && (p.sold !== 'weighed' || p.unitPrice);
  const add = el('button', { className: 'btn go add', onclick: () => addToCart(p, qty, add) }, 'أضف إلى السلة');

  const card = el('article', { className: 'price-card' },
    el('div', { className: 'product-head' }, picture(p), el('div', {}, el('h2', {}, p.name), detail)),
    el('div', { className: 'price' },
      el('div', {}, el('bdi', { className: 'num now' }, amount(p.price)), ' ',
        el('span', { className: 'cur' }, config.currency + (perKg ? ' للكيلو' : ''))),
      saving > 0 && el('div', { className: 'was' }, slant('وفّر ', num(amount(saving))),
        el('span', {}, 'كان ', el('s', {}, amount(p.regularPrice))),
        p.offerUntil && el('span', {}, `العرض حتى ${day(p.offerUntil)}`))),
    el('div', { className: 'price-actions' },
      perKg
        ? el('p', {}, 'لإضافته إلى السلة، امسح ملصق الميزان بعد الوزن.')
        : el('div', { className: 'row' }, stepper(1, (q) => { qty = q; }), add),
      el('div', { className: 'links' },
        el('button', { className: 'link', onclick: () => share(`${p.name} بسعر ${amount(p.price)} ${config.currency} في ${config.storeName}`) }, 'شارك السعر'),
        canReport && el('button', { className: 'link', onclick: () => openReport(p) }, 'سعر الرف مختلف؟')),
      el('p', { className: `meta${offline ? ' stale' : ''}` },
        `${offline ? 'لا يوجد اتصال، وهذا آخر سعر محفوظ. ' : ''}تحديث الأسعار: ${when(updatedAt)}. السعر المعتمد هو سعر الكاشير.`)),
    related.length > 0 && el('div', { className: 'related' }, el('h3', {}, `عروض أخرى في ${p.category}`),
      ...related.map((o) => el('button', { onclick: () => lookup(o.code) },
        el('span', {}, o.name, o.featured ? ' (إعلان)' : ''), el('strong', {}, money(o.price))))));
  $('result').replaceChildren(card);
  card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

$('manual').onsubmit = (e) => {
  e.preventDefault();
  const code = $('code').value.trim();
  if (!code) return;
  $('code').blur();
  lookup(code);
};

// ---------- الكاميرا ----------
const { prepareZXingModule, readBarcodes } = window.ZXingWASM;
prepareZXingModule({ overrides: { locateFile: (path) => `/vendor/${path}` } });
const FORMATS = { formats: ['EAN13', 'EAN8', 'UPCA', 'Code128'], maxNumberOfSymbols: 1 };

let stream = null;
let wakeCamera = false;
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

function cameraProblem(text) {
  $('camera-message').textContent = text;
}

async function startCamera() {
  if (stream) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    return cameraProblem('الكاميرا المباشرة تحتاج رابطًا آمنًا (https). التقط صورة للباركود بدلًا منها.');
  }
  $('start-camera').disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    $('video').srcObject = stream;
    await $('video').play();
  } catch (e) {
    stopCamera();
    return cameraProblem(e.name === 'NotAllowedError'
      ? 'لم يُسمح باستخدام الكاميرا. اسمح بها من إعدادات المتصفح، أو التقط صورة للباركود.'
      : 'تعذّر تشغيل الكاميرا. التقط صورة للباركود أو اكتب رقمه.');
  } finally {
    $('start-camera').disabled = false;
  }
  $('video').hidden = $('camera-tools').hidden = false;
  $('torch').hidden = !stream.getVideoTracks()[0].getCapabilities?.().torch;
  $('torch').setAttribute('aria-pressed', 'false');
  $('camera-idle').hidden = true;
  $('camera').classList.add('live');
  scanLoop(stream);
}

function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
  $('video').hidden = $('camera-tools').hidden = true;
  $('camera-idle').hidden = false;
  $('camera').classList.remove('live', 'hit');
}

async function scanLoop(mine) {
  const video = $('video');
  let candidate = null; // نطلب قراءتين متطابقتين حتى لا نعرض سعر منتج آخر
  let last = null;
  let lastSeen = 0;
  while (stream === mine) {
    if (video.videoWidth) {
      const scale = Math.min(1, 1280 / video.videoWidth);
      canvas.width = video.videoWidth * scale;
      canvas.height = video.videoHeight * scale;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      let hit;
      try {
        [hit] = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), FORMATS);
      } catch (e) {
        console.error(e);
        if (stream === mine) {
          stopCamera();
          cameraProblem('تعذّر تحميل قارئ الباركود. تحقق من الاتصال ثم أعد المحاولة، أو اكتب الرقم.');
        }
        return;
      }
      if (stream !== mine) return;
      const now = Date.now();
      if (last && now - lastSeen > 2000) last = null; // ابتعد المنتج، فيمكن مسحه من جديد
      const code = hit?.text;
      $('camera').classList.toggle('hit', Boolean(code));
      if (code && code === last) lastSeen = now;
      else if (code && code === candidate) {
        last = code;
        lastSeen = now;
        navigator.vibrate?.(60);
        lookup(code);
      }
      if (code) candidate = code;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

$('start-camera').onclick = startCamera;
$('stop-camera').onclick = stopCamera;
$('torch').onclick = async () => {
  const on = $('torch').getAttribute('aria-pressed') !== 'true';
  try {
    await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] });
    $('torch').setAttribute('aria-pressed', String(on));
  } catch {
    $('torch').hidden = true;
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    wakeCamera = Boolean(stream);
    stopCamera();
  } else if (wakeCamera && !$('view-scan').hidden) startCamera();
});

$('photo').onchange = async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  cameraProblem('جارٍ قراءة الصورة…');
  try {
    const [hit] = await readBarcodes(file, { ...FORMATS, tryHarder: true });
    if (!hit) return cameraProblem('لم نجد باركودًا في الصورة. قرّب الكاميرا وتجنّب الانعكاس، ثم صوّر مرة أخرى.');
    cameraProblem('وجّه الكاميرا إلى الباركود، وخذ السعر فورًا');
    lookup(hit.text);
  } catch {
    cameraProblem('تعذّرت قراءة الصورة. صوّر مرة أخرى أو اكتب الرقم.');
  }
};

// ---------- السلة والميزانية ----------
const sum = () => cart.reduce((t, l) => t + l.product.price * l.qty, 0);

function saveCart() {
  store.set('cart', cart);
  store.set('budget', budget);
  renderTotal();
}

function renderTotal() {
  const total = sum();
  const left = budget - total;
  const saved = cart.reduce((t, l) => t + (l.product.regularPrice - l.product.price) * l.qty, 0);
  const pieces = cart.reduce((n, l) => n + l.qty, 0);
  $('cart-count').textContent = pieces ? `(${pieces})` : '';
  $('clear').hidden = !cart.length;
  $('total').className = `total${budget && left < 0 ? ' over' : ''}`;
  if (!cart.length && !budget) return $('total').replaceChildren();
  $('total').replaceChildren(
    el('div', { className: 'figures' }, el('span', {}, 'المجموع ', el('strong', {}, money(total))),
      budget > 0 && el('span', {}, left < 0 ? 'تجاوزت الميزانية بـ ' : 'المتبقي ', money(Math.abs(left)))),
    saved > 0 ? el('div', { className: 'saved' }, 'وفّرت من العروض ', money(saved)) : '',
    budget > 0 ? el('div', { className: 'bar' }, el('i', { style: `width:${Math.min(100, (total / budget) * 100)}%` })) : '');
}

function renderCart() {
  $('cart').replaceChildren(...(cart.length ? cart.map((line) => {
    const p = line.product;
    const total = el('span', { className: 'sum' }, money(p.price * line.qty));
    return el('li', {},
      el('span', { className: 'line-name' }, p.name), total,
      el('span', { className: 'unit' }, p.grams ? el('span', {}, num((p.grams / 1000).toFixed(3)), ' كجم') : money(p.price),
        ' ', el('button', { className: 'link', ariaLabel: `حذف ${p.name}`, onclick: () => {
          cart = cart.filter((l) => l !== line);
          saveCart();
          renderCart();
        } }, 'حذف')),
      stepper(line.qty, (q) => {
        line.qty = q;
        total.replaceChildren(money(p.price * q));
        saveCart();
      }));
  }) : [el('li', { className: 'empty' }, 'سلتك فارغة. امسح أول منتج وسنحسب المجموع لك.')]));
}

/** يحدّث أسعار السلة، لأنها قد تبقى محفوظة من يوم سابق */
async function refreshCart() {
  if (!cart.length) return;
  const lines = [...cart];
  let items;
  try {
    ({ items } = await api('/api/prices', { codes: lines.map((l) => l.product.code) }));
  } catch {
    $('cart-note').textContent = 'تعذّر تحديث الأسعار. المجموع محسوب بآخر أسعار محفوظة.';
    return;
  }
  const changed = [], gone = [];
  lines.forEach((line, i) => {
    if (!items[i]) gone.push(line.product.name);
    else {
      if (items[i].price !== line.product.price) changed.push(line.product.name);
      line.product = items[i];
    }
  });
  $('cart-note').textContent = [
    changed.length && `تغيّر سعر: ${changed.join('، ')}.`,
    gone.length && `لم يعد مسجّلًا، وسعره قديم: ${gone.join('، ')}.`,
  ].filter(Boolean).join(' ');
  saveCart();
  renderCart();
}

$('budget-form').onsubmit = (e) => {
  e.preventDefault();
  const text = $('budget').value.trim();
  const value = text ? toMinor(text) : 0;
  $('budget-error').textContent = value === null ? 'اكتب المبلغ بالأرقام، مثل 150' : '';
  if (value === null) return;
  budget = value;
  $('budget').blur();
  saveCart();
};
$('clear').onclick = () => {
  if (!confirm('هل تريد حذف كل المنتجات من السلة؟')) return;
  cart = [];
  $('cart-note').textContent = '';
  saveCart();
  renderCart();
};

// ---------- العروض ----------
let offers = [];
let category = null;

function offerCard(p) {
  const off = Math.floor((1 - p.price / p.regularPrice) * 100);
  const add = el('button', { className: 'btn', ariaLabel: `أضف ${p.name} إلى السلة`, onclick: () => addToCart(p, 1, add) }, 'أضف');
  return el('article', { className: 'offer' },
    off > 0 && slant('خصم ', num(`${off}%`)), p.featured && el('span', { className: 'ad' }, 'إعلان'),
    picture(p), el('h3', {}, p.name),
    el('div', { className: 'amount' }, el('strong', {}, num(amount(p.price))), p.sold === 'per-kg' && ' للكيلو',
      off > 0 && el('s', {}, amount(p.regularPrice))),
    p.offerUntil && el('div', { className: 'until' }, `حتى ${day(p.offerUntil)}`),
    p.sold !== 'per-kg' && add);
}

function renderOffers() {
  $('home-offers').hidden = !offers.length;
  $('rail').replaceChildren(...offers.slice(0, 8).map(offerCard));
  const categories = [...new Set(offers.map((p) => p.category).filter(Boolean))];
  if (!categories.includes(category)) category = null;
  $('chips').replaceChildren(...(categories.length > 1 ? [null, ...categories] : []).map((c) =>
    el('button', { ariaPressed: String(c === category), onclick: () => { category = c; renderOffers(); } }, c ?? 'الكل')));
  const shown = offers.filter((p) => !category || p.category === category);
  $('offers').replaceChildren(...(shown.length ? shown.map(offerCard) : [el('p', {}, 'لا توجد عروض اليوم. امسح أي منتج لمعرفة سعره.')]));
}

async function loadOffers() {
  try {
    ({ items: offers } = await api('/api/offers'));
  } catch { /* تبقى العروض المعروضة كما هي */ }
  renderOffers();
}

function showView(view) {
  for (const name of ['scan', 'offers', 'cart']) $(`view-${name}`).hidden = name !== view;
  for (const b of document.querySelectorAll('[data-view]')) {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  if (view !== 'scan') stopCamera();
  if (view === 'offers') loadOffers();
  if (view === 'cart') {
    renderCart();
    refreshCart();
  }
  scrollTo(0, 0);
}
for (const b of document.querySelectorAll('[data-view], [data-go]')) b.onclick = () => showView(b.dataset.view ?? b.dataset.go);

// ---------- بلاغ اختلاف السعر ----------
let reported = null;
function openReport(p) {
  reported = p;
  $('report-product').replaceChildren(`${p.name}، والسعر في المنظومة `, money(p.unitPrice ?? p.price), p.sold === 'piece' ? '' : ' للكيلو');
  $('shelf-price').value = '';
  $('report-error').textContent = '';
  $('report').showModal();
}
$('report-cancel').onclick = () => $('report').close();
$('report-form').onsubmit = async (e) => {
  e.preventDefault();
  try {
    await api('/api/reports', { code: reported.code, shelfPrice: $('shelf-price').value });
    $('report').close();
    showMessage('وصل بلاغك', 'شكرًا لك. ستراجع إدارة السوق السعر على الرف.');
  } catch (err) {
    $('report-error').textContent = err.status ? err.message : 'لا يوجد اتصال. حاول مرة أخرى.';
  }
};

// ---------- البداية ----------
function renderAll() {
  $('store').textContent = config.storeName;
  $('budget').value = budget ? budget / 10 ** config.decimals : '';
  renderTotal();
}
renderAll();
api('/api/config').then((c) => {
  config = c;
  store.set('config', c);
  renderAll();
  if (c.open === false) return showMessage('الخدمة متوقفة مؤقتًا', 'خدمة سعّرلي متوقفة الآن في هذا المحل. اسأل أحد الموظفين عن السعر.');
  return loadOffers();
}, () => {});
navigator.serviceWorker?.register('/sw.js').catch(() => {});
