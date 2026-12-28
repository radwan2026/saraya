const $ = (id) => document.getElementById(id);
const BASE = /^\/s\/[a-z0-9-]+/.exec(location.pathname)?.[0] ?? ''; // فارغ لسوق المنصة
let config = await (await fetch(`${BASE}/api/config`)).json();
const unit = 10 ** config.decimals;
const plain = (v) => (v === undefined ? '' : (v / unit).toFixed(config.decimals));
const money = (v) => `${plain(v)} ${config.currency}`;
const when = (iso) => new Date(iso).toLocaleString('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

async function api(path, body) {
  const res = await fetch(`${BASE}/api/admin/${path}`, body !== undefined ? { method: 'POST', headers: { 'X-Admin': '1' }, body } : undefined);
  if (BASE && res.status === 401) location.reload(); // انتهت الجلسة، فتظهر صفحة الدخول
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { data });
  return data;
}
const errorText = (e) => (e.data ? e.message : 'تعذّر الاتصال بالتطبيق. تأكد أنه يعمل ثم حاول مرة أخرى.');

/** اسم المحل في كل صفحة وفي عنوان التبويب، فقد يدير التاجر أكثر من فرع */
function showShopName() {
  for (const n of document.querySelectorAll('[data-shop-name]')) n.textContent = config.storeName;
  document.title = `${config.storeName} | سعّرلي`;
}
showShopName();

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

function table(target, heads, rows, empty) {
  if (!rows.length) return target.replaceChildren(el('p', { textContent: empty }));
  const t = el('table');
  t.createTHead().insertRow().append(...heads.map((h) => el('th', { textContent: h })));
  const body = t.createTBody();
  for (const r of rows) {
    const tr = body.insertRow();
    for (const c of r) tr.insertCell().append(c);
  }
  target.replaceChildren(t);
}

// ---------- الرئيسية والتنبيهات ----------
async function refresh() {
  const s = await api('stats');
  $('empty-start').hidden = s.products > 0;
  $('facts').replaceChildren(...[
    ['المنتجات', s.products], ['في صفحة العروض', s.offers], ['عمليات المسح', s.totalScans],
    ['آخر تحديث للأسعار', s.updatedAt ? when(s.updatedAt) : 'لا يوجد'],
  ].map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  const max = Math.max(1, ...s.week.map((d) => d.count));
  $('week').replaceChildren(...s.week.map((d) => {
    const bar = el('i');
    bar.style.height = `${(d.count / max) * 65}px`;
    return el('li', {}, el('div', {}, String(d.count), bar), new Date(`${d.date}T12:00`).toLocaleDateString('ar', { weekday: 'long' }));
  }));
  table($('top'), ['المنتج', 'مرات المسح'], s.top.map((p) => [p.name, String(p.count)]), 'لم يمسح أحد منتجًا بعد.');

  const alerts = s.missing.length + s.reports.length;
  $('alert-count').hidden = !alerts;
  $('alert-count').textContent = alerts;
  table($('missing'), ['الباركود', 'مرات المسح', 'آخر مرة', ''], s.missing.map((m) => [m.code, String(m.count), when(m.lastAt),
    el('button', { className: 'btn', textContent: 'عرّف المنتج', onclick: () => openEditor({ code: m.code }, true) })]),
  'كل ما مسحه المتسوقون له سعر.');
  table($('reports'), ['المنتج', 'سعر الرف', 'سعر المنظومة', 'الوقت', ''], s.reports.map((r) => [r.name, money(r.shelfPrice), money(r.systemPrice), when(r.at),
    el('button', { className: 'btn', textContent: 'تم الحل', onclick: async (e) => {
      e.target.disabled = true;
      await api(`reports/${r.id}/resolve`, '').catch((err) => toast(errorText(err)));
      refresh();
    } })]), 'لا توجد بلاغات مفتوحة.');
}

// ---------- الصور ----------
const PHOTO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/></svg>';
function drawPicture(target, image) {
  if (/^(up:|https:\/\/)/.test(image ?? '')) target.replaceChildren(el('img', { src: image.startsWith('up:') ? `${BASE}/api/image/${image.slice(3)}` : image, alt: '' }));
  else if (image && image.length <= 8) target.textContent = image;
  else target.innerHTML = PHOTO;
}

/** يصغّر الصورة في المتصفح: صورة الهاتف عدة ميغابايت، ويكفي المتسوق أقل من 100 كيلوبايت */
async function shrink(source) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  } catch {
    throw Object.assign(new Error('تعذّر فتح هذه الصورة. استخدم صورة JPG أو PNG.'), { data: {} });
  }
  const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
  const canvas = el('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
  const g = canvas.getContext('2d');
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const encode = (type) => new Promise((done) => { canvas.toBlob(done, type, 0.82); });
  const webp = await encode('image/webp');
  if (webp?.type === 'image/webp') return webp;
  // متصفحات آيفون لا تنتج WebP، وصيغة JPG بلا شفافية
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  return encode('image/jpeg');
}
const upload = async (source, code) => (await api(`image${code ? `?code=${encodeURIComponent(code)}` : ''}`, await shrink(source))).image;

function photoPicker(p) {
  const box = el('span', { className: 'thumb' });
  drawPicture(box, p.image);
  const input = el('input', { type: 'file', accept: 'image/*', ariaLabel: `${p.image ? 'غيّر' : 'أضف'} صورة ${p.name}` });
  input.onchange = async () => {
    if (!input.files[0]) return;
    box.classList.add('busy');
    try {
      p.image = await upload(input.files[0], p.code);
      drawPicture(box, p.image);
      toast(`حُفظت صورة «${p.name}»`);
    } catch (e) {
      toast(errorText(e));
    }
    box.classList.remove('busy');
    input.value = '';
  };
  return el('label', { className: 'file' }, box, input);
}

// اسم كل صورة هو باركود المنتج، مثل 6240000669027.jpg
$('bulk').onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  const say = (...nodes) => $('bulk-result').replaceChildren(...nodes);
  const failed = [];
  let done = 0;
  $('bulk').disabled = true;
  for (const [i, f] of files.entries()) {
    say(el('p', { textContent: `جارٍ رفع الصورة ${i + 1} من ${files.length}…` }));
    const code = f.name.replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$/, '').trim();
    try {
      await upload(f, code);
      done++;
    } catch (err) {
      failed.push(`${f.name}: ${errorText(err)}`);
    }
  }
  $('bulk').disabled = false;
  say(el('p', { textContent: `أُضيفت ${done} من ${files.length} صورة.${failed.length ? ' يجب أن يكون اسم كل صورة هو باركود المنتج، مثل 6240000669027.jpg. لم تُضف:' : ''}` }),
    failed.length ? el('ul', { className: 'issues' }, ...failed.map((textContent) => el('li', { textContent }))) : '');
  loadProducts();
};

// ---------- المنتجات ----------
let page = 0;
let searchId = 0;
async function loadProducts() {
  const id = ++searchId;
  const q = $('search').value.trim();
  const { items, total, size } = await api(`products?q=${encodeURIComponent(q)}&page=${page}${$('offers-only').checked ? '&offers=1' : ''}`);
  if (id !== searchId) return;
  if (!items.length && page > 0) {
    page = Math.max(0, Math.ceil(total / size) - 1);
    return loadProducts();
  }
  $('product-count').textContent = total ? `${total} منتج` : '';
  table($('products'), ['الصورة', 'المنتج', 'السعر', 'العرض', 'الباركود', 'القسم', ''], items.map((p) => [
    photoPicker(p), p.name + (p.featured ? ' (مميز)' : ''), money(p.price) + (p.unit === 'kg' ? ' للكيلو' : ''),
    p.offerPrice ? money(p.offerPrice) + (p.offerUntil ? ` حتى ${p.offerUntil}` : '') : '',
    p.code, p.category ?? '',
    el('button', { className: 'btn', textContent: 'تعديل', ariaLabel: `تعديل ${p.name}`, onclick: () => openEditor(p) }),
  ]), q || $('offers-only').checked ? 'لا يوجد منتج يطابق بحثك.' : 'لا توجد منتجات بعد. ارفع ملف Excel أو أضف منتجًا.');
  $('pager').hidden = total <= size;
  $('page-no').textContent = `صفحة ${page + 1} من ${Math.max(1, Math.ceil(total / size))}`;
  $('prev').disabled = page === 0;
  $('next').disabled = (page + 1) * size >= total;
}
let typing;
$('search').oninput = () => {
  clearTimeout(typing);
  typing = setTimeout(() => { page = 0; loadProducts(); }, 200);
};
$('prev').onclick = () => { page--; loadProducts(); };
$('next').onclick = () => { page++; loadProducts(); };

$('offers-only').onchange = () => { page = 0; loadProducts(); };

function showPhoto() {
  const { image } = $('product-form').elements;
  drawPicture($('photo-preview'), image.value.trim());
  $('photo-label').textContent = image.value ? 'غيّر الصورة' : 'صوّر المنتج أو اختر صورة';
  $('photo-remove').hidden = !image.value;
}
$('product-form').elements.image.oninput = showPhoto;
$('photo-remove').onclick = () => { $('product-form').elements.image.value = ''; showPhoto(); };
$('photo').onchange = async (e) => {
  const [source] = e.target.files;
  e.target.value = '';
  if (!source) return;
  const save = $('product-form').querySelector('.go');
  save.disabled = true; // حتى لا يُحفظ المنتج قبل وصول صورته
  $('photo-label').textContent = 'جارٍ رفع الصورة…';
  $('editor-error').textContent = '';
  try {
    $('product-form').elements.image.value = await upload(source);
  } catch (err) {
    $('editor-error').textContent = errorText(err);
  }
  save.disabled = false;
  showPhoto();
};

let editing = null;
function openEditor(p, isNew = false) {
  editing = isNew ? null : p;
  const f = $('product-form').elements;
  f.barcode.value = p.code ?? '';
  for (const k of ['name', 'category', 'image', 'offerUntil']) f[k].value = p[k] ?? '';
  f.price.value = plain(p.price);
  f.offerPrice.value = plain(p.offerPrice);
  f.unit.value = p.unit ?? 'piece';
  f.featured.checked = Boolean(p.featured);
  $('editor-title').textContent = isNew ? 'منتج جديد' : 'تعديل المنتج';
  $('editor-delete').hidden = isNew;
  $('editor-error').textContent = '';
  showPhoto();
  $('editor').showModal();
  (p.code ? f.name : f.barcode).focus();
}
$('new-product').onclick = () => openEditor({}, true);
document.querySelector('[data-new]').onclick = () => setTimeout(() => openEditor({}, true));
$('editor-cancel').onclick = () => $('editor').close();
$('product-form').onsubmit = async (e) => {
  e.preventDefault();
  const values = Object.fromEntries(new FormData(e.target));
  values.featured = values.featured ? 'نعم' : '';
  try {
    const { product, warnings } = await api('products', JSON.stringify({ ...values, originalCode: editing?.code }));
    $('editor').close();
    toast(warnings.length ? `حُفظ «${product.name}». تنبيه: ${warnings.join('، ')}` : `حُفظ «${product.name}»، ويمكن للمتسوق مسحه الآن`);
    loadProducts();
    refresh();
  } catch (err) {
    $('editor-error').textContent = errorText(err);
  }
};
$('editor-delete').onclick = async () => {
  if (!confirm(`هل تريد حذف «${editing.name}»؟ لن يجد المتسوق سعره بعد الحذف.`)) return;
  try {
    await api('products/delete', JSON.stringify({ code: editing.code }));
    $('editor').close();
    toast('حُذف المنتج');
    loadProducts();
    refresh();
  } catch (err) {
    $('editor-error').textContent = errorText(err);
  }
};

// ---------- رفع الملف ----------
const FIELDS = [
  ['barcode', 'الباركود'], ['name', 'اسم المنتج'], ['price', 'السعر'], ['offerPrice', 'سعر العرض'], ['offerUntil', 'نهاية العرض'],
  ['unit', 'الوحدة'], ['category', 'القسم'], ['image', 'صورة المنتج'], ['featured', 'مميز'], ['barcodeImage', 'صورة الباركود'],
];
let file = null;
let preview = null;

function importMessage(text, bad, d = {}) {
  const issues = [...(d.errors ?? []).map((i) => ['لم يُحفظ', i]), ...(d.warnings ?? []).map((i) => ['تنبيه', i])];
  $('import-result').replaceChildren(el('p', { textContent: text, className: bad ? 'bad' : '' }),
    issues.length ? el('ul', { className: 'issues' }, ...issues.map(([kind, i]) => el('li', { textContent: `السطر ${i.line} (${kind}): ${i.message}` }))) : '');
}

async function loadPreview(params = {}) {
  const query = new URLSearchParams(params);
  try {
    preview = await api(`preview?${query}`, file);
  } catch (e) {
    $('mapping').hidden = true;
    return importMessage(errorText(e), true);
  }
  $('mapping').hidden = false;
  $('mapping-error').textContent = '';
  $('sheet-field').hidden = preview.sheets.length < 2;
  $('sheet').replaceChildren(...preview.sheets.map((s, i) => new Option(s, i, false, String(i) === String(params.sheet ?? 0))));
  $('header').replaceChildren(new Option('الملف بلا عناوين', -1, false, preview.header === -1),
    ...preview.head.map((h) => new Option(`السطر ${h.line}: ${h.text || 'صور فقط'}`, h.index, false, h.index === preview.header)));
  $('mapping-note').textContent = preview.guessed.length
    ? `تعرّفنا على بعض الأعمدة من محتواها: ${preview.guessed.map((g) => FIELDS.find(([f]) => f === g)[1]).join('، ')}. راجعها قبل الحفظ.`
    : `في الملف ${preview.rows} صف. راجع نوع كل عمود، ثم احفظ.`;

  const t = el('table');
  const head = t.createTHead().insertRow();
  preview.titles.forEach((title, i) => {
    const select = el('select', { ariaLabel: `نوع العمود ${title || i + 1}` });
    select.append(new Option('تجاهل', ''), ...FIELDS.map(([f, label]) => new Option(label, f, false, preview.columns[f] === i)));
    select.onchange = () => {
      // لكل نوع عمود واحد فقط
      if (select.value) for (const other of head.querySelectorAll('select')) if (other !== select && other.value === select.value) other.value = '';
      paint();
    };
    head.append(el('th', {}, el('span', { textContent: title || `العمود ${i + 1}` }), select));
  });
  const body = t.createTBody();
  for (const row of preview.sample) {
    const tr = body.insertRow();
    for (const c of row) tr.insertCell().textContent = c;
  }
  const paint = () => {
    $('price-note').textContent = '';
    head.querySelectorAll('select').forEach((s, i) => {
      for (const row of t.rows) row.cells[i]?.classList.toggle('used', Boolean(s.value));
      if (s.value !== 'price') return;
      $('mapping-error').textContent = '';
      const without = preview.rows - preview.priced[i];
      $('price-note').textContent = `في عمود السعر المختار سعر لـ ${preview.priced[i]} منتج من ${preview.rows}.${without ? ` الباقي (${without}) لن يُحفظ.` : ''}`;
    });
  };
  paint();
  $('preview').replaceChildren(t);
  if (preview.columns.price === undefined) $('mapping-error').textContent = 'اختر عمود سعر البيع للزبون، فلم نتعرف عليه بثقة.';
}

function pickFile(f) {
  if (!f) return;
  file = f;
  importMessage(`الملف: ${f.name}`);
  loadPreview();
}
function resetImport() {
  file = preview = null;
  $('mapping').hidden = true;
}
$('file').onchange = (e) => {
  pickFile(e.target.files[0]);
  e.target.value = '';
};
$('drop').ondragover = (e) => { e.preventDefault(); $('drop').classList.add('over'); };
$('drop').ondragleave = () => $('drop').classList.remove('over');
$('drop').ondrop = (e) => {
  e.preventDefault();
  $('drop').classList.remove('over');
  pickFile(e.dataTransfer.files[0]);
};
$('sheet').onchange = () => loadPreview({ sheet: $('sheet').value });
$('header').onchange = () => loadPreview({ sheet: $('sheet').value || 0, header: $('header').value });
$('cancel-import').onclick = () => { resetImport(); $('import-result').replaceChildren(); };
$('mapping').onsubmit = async (e) => {
  e.preventDefault();
  const columns = {};
  $('preview').querySelectorAll('select').forEach((s, i) => { if (s.value) columns[s.value] = i; });
  const missing = FIELDS.slice(0, 3).filter(([f]) => columns[f] === undefined && !(f === 'barcode' && columns.barcodeImage !== undefined));
  if (missing.length) {
    $('mapping-error').textContent = `حدّد عمود: ${missing.map(([, label]) => label).join('، ')}`;
    return;
  }
  const mode = new FormData(e.target).get('mode');
  if (mode === 'replace' && !confirm(`سيُحذف كل ما هو مسجّل الآن في «${config.storeName}»، ويحل محتوى الملف مكانه. هل تريد المتابعة؟`)) return;
  const query = new URLSearchParams({ mode, header: preview.header, sheet: $('sheet').value || 0, columns: JSON.stringify(columns) });
  if (mode === 'replace') query.set('force', '1');
  $('do-import').disabled = true;
  $('do-import').textContent = 'جارٍ الحفظ…';
  try {
    const r = await api(`import?${query}`, file).catch((err) => {
      if (!err.data?.samePrice || !confirm(`${err.message}.\n\nهل كل منتجاتك بهذا السعر فعلًا؟`)) throw err;
      query.set('samePrice', '1');
      return api(`import?${query}`, file);
    });
    const done = mode === 'merge' ? `أُضيف ${r.added} منتج، وحُدّث ${r.updated}` : `حُفظ ${r.imported} منتج`;
    importMessage(`${done}. يمكن للمتسوق مسحها الآن.${r.errorCount ? ` لم تُحفظ ${r.errorCount} من الصفوف:` : ''}`, false, r);
    $('import-result').append(el('div', { className: 'row' },
      el('a', { className: 'btn go', href: `${BASE}/poster`, textContent: 'ملصق محلك جاهز، افتحه' }),
      el('a', { className: 'btn', href: '#products', textContent: 'اعرض المنتجات' })));
    resetImport();
    refresh();
  } catch (err) {
    $('mapping-error').textContent = errorText(err);
    if (err.data?.errors) importMessage(err.message, true, err.data);
  } finally {
    $('do-import').disabled = false;
    $('do-import').textContent = 'احفظ المنتجات';
  }
};

// ---------- الإعدادات ----------
for (const k of ['storeName', 'currency', 'contactWhatsapp']) $('settings').elements[k].value = config[k] ?? '';
$('settings').onsubmit = async (e) => {
  e.preventDefault();
  try {
    const saved = await api('settings', JSON.stringify(Object.fromEntries(new FormData(e.target))));
    config = { ...config, ...saved };
    showShopName();
    e.target.elements.contactWhatsapp.value = saved.contactWhatsapp;
    $('settings-status').textContent = 'حُفظت الإعدادات.';
  } catch (err) {
    $('settings-status').textContent = errorText(err);
  }
};

// ---------- المحل المشترك ----------
const STATUS = { active: 'ساري', grace: 'انتهى، والخدمة ما زالت تعمل أيامًا قليلة', expired: 'منتهٍ', suspended: 'موقوف' };
if (BASE) {
  for (const n of document.querySelectorAll('[data-owner]')) n.hidden = true;
  for (const n of document.querySelectorAll('[data-shop]')) n.hidden = false;
  $('visit').href = BASE;
  $('poster').href = `${BASE}/poster`;
  api('account').then(({ shop }) => {
    const date = new Date(`${shop.paidUntil}T12:00`).toLocaleDateString('ar-u-nu-latn', { dateStyle: 'long' });
    const days = Math.round((new Date(`${shop.paidUntil}T12:00`) - new Date().setHours(12, 0, 0, 0)) / 864e5);
    $('subscription').textContent = `اشتراكك ${STATUS[shop.status]}. آخر يوم: ${date}.`;
    const text = {
      active: days <= 7 && `آخر يوم في اشتراكك ${date}. جدّده لتستمر الخدمة لزبائنك.`,
      grace: `انتهى اشتراكك في ${date}. جدّده قريبًا حتى لا تتوقف الأسعار عن زبائنك.`,
      expired: `انتهى اشتراكك في ${date}، فتوقفت الأسعار عن الزبائن. منتجاتك محفوظة وتعود فور التجديد.`,
      suspended: 'محلك موقوف حاليًا، ولا تظهر الأسعار للزبائن. منتجاتك محفوظة.',
    }[shop.status];
    if (!text) return;
    $('account').replaceChildren(text);
    $('account').classList.toggle('bad', shop.status !== 'active');
    if (shop.ownerWhatsapp) {
      $('account').append(' ', el('a', { href: `https://wa.me/${shop.ownerWhatsapp}?text=${encodeURIComponent(`أريد تجديد اشتراك سعّرلي لمحل ${shop.name}`)}`, target: '_blank', rel: 'noopener', textContent: 'راسلنا على واتساب' }));
    }
    $('account').hidden = false;
  }).catch(() => {});
  $('logout').onclick = async () => {
    await fetch(`${BASE}/api/logout`, { method: 'POST', headers: { 'X-Admin': '1' } });
    location.reload();
  };
  $('password-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('password', JSON.stringify(Object.fromEntries(new FormData(e.target))));
      e.target.reset();
      $('password-status').textContent = 'تغيّرت كلمة المرور. ادخل بها من الآن على كل أجهزتك.';
    } catch (err) {
      $('password-status').textContent = errorText(err);
    }
  };
}

// ---------- التنقل ----------
const pages = ['home', 'products', 'import', 'alerts', 'promote', 'settings'];
function route() {
  const now = pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  for (const p of pages) $(`page-${p}`).hidden = p !== now;
  for (const a of document.querySelectorAll('.side nav a')) {
    if (a.hash === `#${now}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (now === 'products') loadProducts().catch((e) => toast(errorText(e)));
  if (now === 'home' || now === 'alerts') refresh().catch((e) => toast(errorText(e)));
  if (now === 'promote') loadQr().catch((e) => toast(errorText(e)));
  scrollTo(0, 0);
}
async function loadQr() {
  const qr = await api('../qr');
  $('qr').innerHTML = qr.svg;
  $('qr-url').textContent = qr.url;
  $('qr-warning').hidden = new URL(qr.url).hostname !== 'localhost';
}
addEventListener('hashchange', route);
route();
refresh().catch(() => {});
