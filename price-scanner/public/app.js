const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* التخزين ممتلئ أو محظور */ }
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
const when = (iso) => new Date(iso).toLocaleString('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });

function toMinor(text) {
  const s = text.trim().replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[٫,]/, '.');
  if (!/^\d{1,9}(\.\d+)?$/.test(s)) return null;
  return Math.round(Number(s) * 10 ** config.decimals);
}

async function api(path, body) {
  const res = await fetch(path, body && {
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
    const { product, updatedAt } = await api(`/api/product/${encodeURIComponent(code)}`);
    cache[product.code] = { product, updatedAt };
    const keys = Object.keys(cache);
    if (keys.length > 500) delete cache[keys[0]];
    store.set('prices', cache);
    if (id === lookupId) showProduct(product, updatedAt, false);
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

function picture(p) {
  if (!p.image) return null;
  if (/^https:\/\//.test(p.image)) return el('div', { className: 'pic' }, el('img', { src: p.image, alt: '' }));
  return p.image.length <= 8 ? el('div', { className: 'pic', 'aria-hidden': 'true' }, p.image) : null;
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

function showProduct(p, updatedAt, offline) {
  let qty = 1;
  const perKg = p.sold === 'per-kg';
  const detail = p.sold === 'weighed' && p.grams
    ? el('p', {}, num((p.grams / 1000).toFixed(3)), ' كجم × ', money(p.unitPrice))
    : p.category && el('p', {}, p.category);

  const add = el('button', { className: 'btn add', onclick: () => {
    const line = cart.find((l) => l.product.code === p.code);
    // كل ملصق ميزان قطعة مستقلة، لكن قد تتطابق قطعتان في الوزن
    if (line) Object.assign(line, { product: p, qty: Math.min(99, line.qty + qty) });
    else cart.push({ product: p, qty });
    saveCart();
    add.textContent = 'أُضيف إلى السلة';
    add.disabled = true;
    setTimeout(() => { add.textContent = 'أضف إلى السلة'; add.disabled = false; }, 1200);
  } }, 'أضف إلى السلة');

  $('result').replaceChildren(el('article', { className: 'tag' },
    el('div', { className: 'tag-head' }, picture(p), el('div', {}, el('h2', {}, p.name), detail)),
    el('div', { className: 'tag-price' },
      el('div', {}, el('bdi', { className: 'num now' }, amount(p.price)), ' ',
        el('span', { className: 'cur' }, config.currency + (perKg ? ' للكيلو' : ''))),
      p.regularPrice > p.price && el('p', { className: 'was' }, 'عرض، بدلًا من ', el('s', {}, amount(p.regularPrice)),
        p.offerUntil ? ` حتى ${p.offerUntil}` : '')),
    el('div', { className: 'tag-foot' },
      perKg
        ? el('p', {}, 'لإضافته إلى السلة، امسح ملصق الميزان بعد الوزن.')
        : el('div', { className: 'row' }, stepper(1, (q) => { qty = q; }), add),
      el('p', { className: `meta${offline ? ' stale' : ''}` },
        `${offline ? 'لا يوجد اتصال، وهذا آخر سعر محفوظ. ' : ''}تحديث الأسعار: ${when(updatedAt)}. السعر المعتمد هو سعر الكاشير.`),
      !offline && (p.sold !== 'weighed' || p.unitPrice) && el('button', { className: 'btn quiet', onclick: () => openReport(p) }, 'السعر مختلف على الرف؟'))));
  $('result').scrollIntoView({ block: 'nearest' });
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
    return cameraProblem('الكاميرا المباشرة تحتاج رابطًا آمنًا (https). استخدم «صوّر الباركود» بدلًا منها.');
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
      ? 'لم يُسمح باستخدام الكاميرا. اسمح بها من إعدادات المتصفح، أو استخدم «صوّر الباركود».'
      : 'تعذّر تشغيل الكاميرا. استخدم «صوّر الباركود» أو اكتب الرقم.');
  } finally {
    $('start-camera').disabled = false;
  }
  $('video').hidden = $('stop-camera').hidden = false;
  $('camera-idle').hidden = true;
  $('camera').classList.add('live');
  scanLoop(stream);
}

function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('video').srcObject = null;
  $('video').hidden = $('stop-camera').hidden = true;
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
    cameraProblem('وجّه الكاميرا إلى باركود المنتج');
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
  const pieces = cart.reduce((n, l) => n + l.qty, 0);
  $('cart-count').textContent = pieces ? `(${pieces})` : '';
  $('clear').hidden = !cart.length;
  $('total').className = `total${budget && left < 0 ? ' over' : ''}`;
  $('total').replaceChildren(
    el('div', { className: 'figures' }, el('span', {}, 'المجموع ', el('strong', {}, money(total))),
      budget > 0 && el('span', {}, left < 0 ? 'تجاوزت الميزانية بـ ' : 'المتبقي ', money(Math.abs(left)))),
    budget > 0 ? el('div', { className: 'bar' }, el('i', { style: `width:${Math.min(100, (total / budget) * 100)}%` })) : '');
}

function renderCart() {
  $('cart').replaceChildren(...(cart.length ? cart.map((line) => {
    const p = line.product;
    const total = el('span', { className: 'sum' }, money(p.price * line.qty));
    return el('li', {},
      el('span', { className: 'line-name' }, p.name), total,
      el('span', { className: 'unit' }, p.grams ? el('span', {}, num((p.grams / 1000).toFixed(3)), ' كجم') : money(p.price),
        ' ', el('button', { className: 'btn quiet', ariaLabel: `حذف ${p.name}`, onclick: () => {
          cart = cart.filter((l) => l !== line);
          saveCart();
          renderCart();
        } }, 'حذف')),
      stepper(line.qty, (q) => {
        line.qty = q;
        total.replaceChildren(money(p.price * q));
        saveCart();
      }));
  }) : [el('li', { className: 'empty' }, 'سلتك فارغة. امسح منتجًا وأضفه ليظهر هنا.')]));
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

for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => {
    const view = button.dataset.view;
    $('view-scan').hidden = view !== 'scan';
    $('view-cart').hidden = view !== 'cart';
    for (const b of document.querySelectorAll('[data-view]')) b.toggleAttribute('aria-current', b === button);
    if (view === 'cart') {
      stopCamera();
      renderCart();
      refreshCart();
    }
    scrollTo(0, 0);
  };
}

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
}, () => {});
navigator.serviceWorker?.register('/sw.js').catch(() => {});
