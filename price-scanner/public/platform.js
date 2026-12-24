const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const PERIODS = [['1', 'شهر'], ['3', '3 أشهر'], ['6', '6 أشهر'], ['12', 'سنة'], ['14d', '14 يومًا (تجربة)']];
const STATUS = { active: 'ساري', grace: 'في مهلة التجديد', expired: 'منتهٍ', suspended: 'موقوف' };
const day = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('ar-u-nu-latn', { dateStyle: 'long' });
const periodOptions = () => PERIODS.map(([value, textContent]) => el('option', { value, textContent }));

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}

async function api(path = '', body) {
  let res;
  try {
    res = await fetch(`/api/platform/shops${path}`, body && { method: 'POST', headers: { 'X-Admin': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('تعذّر الاتصال. تأكد من الإنترنت ثم حاول مرة أخرى.');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

let shops = [];
let base = '';

function showCredentials(shop, password) {
  const text = `بيانات محل ${shop.name} في سعّرلي\n\nلوحة الإدارة:\n${base}${shop.slug}/admin\n\nكلمة المرور:\n${password}\n\nصفحة الزبائن:\n${base}${shop.slug}`;
  $('secret').textContent = text;
  $('send').href = `https://wa.me/${shop.phone ?? ''}?text=${encodeURIComponent(text)}`;
  $('copy').onclick = () => navigator.clipboard.writeText(text).then(() => toast('نُسخت البيانات'), () => toast('حدّد النص وانسخه يدويًا'));
  $('credentials').showModal();
}

/** زر ينفّذ أمرًا على المحل ثم يحدّث القائمة */
function action(label, run, className = 'btn') {
  return el('button', { className, type: 'button', textContent: label, onclick: async (e) => {
    e.target.disabled = true;
    try {
      await run();
    } catch (err) {
      toast(err.message);
    }
    e.target.disabled = false;
  } });
}

function card(shop) {
  const { slug, name } = shop;
  const period = el('select', { ariaLabel: `مدة تجديد ${name}` }, ...periodOptions());
  const suspended = shop.status === 'suspended';
  return el('li', { className: 'panel shop' },
    el('header', {}, el('h3', { textContent: name }), el('span', { className: `badge ${shop.status}`, textContent: STATUS[shop.status] })),
    el('p', {}, `آخر يوم في الاشتراك: ${day(shop.paidUntil)}. `, el('a', { href: `${base}${slug}`, target: '_blank', rel: 'noopener', dir: 'ltr', textContent: `${base}${slug}`.replace(/^https?:\/\//, '') })),
    el('div', { className: 'row' }, period, action('جدّد', async () => {
      const label = period.selectedOptions[0].textContent;
      if (!confirm(`تجديد اشتراك «${name}» لمدة ${label}؟`)) return;
      const r = await api(`/${slug}/renew`, { period: period.value });
      await load();
      toast(`جُدّد اشتراك ${name} حتى ${day(r.shop.paidUntil)}`);
    }, 'btn go')),
    el('div', { className: 'row' },
      action('ادخل لوحة المحل', async () => {
        await api(`/${slug}/enter`, {});
        location.href = `/s/${slug}/admin`;
      }),
      action('كلمة مرور جديدة', async () => {
        if (!confirm(`ستتوقف كلمة مرور «${name}» الحالية. هل تريد إنشاء غيرها؟`)) return;
        showCredentials(shop, (await api(`/${slug}/password`, {})).password);
      }),
      action(suspended ? 'أعد التشغيل' : 'أوقف الخدمة', async () => {
        if (!suspended && !confirm(`لن يرى زبائن «${name}» الأسعار حتى تعيد التشغيل. هل تريد الإيقاف؟`)) return;
        await api(`/${slug}/suspend`, { value: !suspended });
        await load();
      }),
      action('احذف المحل', async () => {
        if (prompt(`سيتوقف رمز QR ولوحة المحل نهائيًا. للتأكيد اكتب رابط المحل: ${slug}`)?.trim() !== slug) return;
        await api(`/${slug}/remove`, {});
        await load();
        toast(`حُذف ${name}`);
      }, 'btn danger')));
}

function render() {
  const q = $('search').value.trim().toLowerCase();
  const found = shops.filter((s) => `${s.name} ${s.slug}`.toLowerCase().includes(q));
  const count = (...wanted) => shops.filter((s) => wanted.includes(s.status)).length;
  $('facts').replaceChildren(...[['كل المحلات', shops.length], ['ساري', count('active')], ['في مهلة التجديد', count('grace')], ['متوقف', count('expired', 'suspended')]]
    .map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  $('search').hidden = shops.length < 6;
  $('shops').replaceChildren(...found.map(card));
  if (!found.length) {
    $('shops').append(el('li', { className: 'panel' }, el('p', { textContent: shops.length ? 'لا يوجد محل بهذا الاسم.' : 'لا يوجد محل مشترك بعد. اضغط «أضف محلًا» لإنشاء أول محل.' })));
  }
}

async function load() {
  ({ shops, url: base } = await api());
  render();
}

$('new-period').append(...periodOptions());
$('search').oninput = render;
const showSlug = () => { $('slug-preview').textContent = base + ($('new-form').elements.slug.value.trim().toLowerCase() || 'alnoor'); };
$('new-form').elements.slug.oninput = showSlug;
$('add').onclick = () => {
  $('new-form').reset();
  $('new-error').textContent = '';
  showSlug();
  $('new-shop').showModal();
};
document.querySelector('[data-close]').onclick = () => $('new-shop').close();
$('new-form').onsubmit = async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('.go');
  button.disabled = true;
  try {
    const { shop, password } = await api('', Object.fromEntries(new FormData(e.target)));
    $('new-shop').close();
    showCredentials(shop, password);
    await load();
  } catch (err) {
    $('new-error').textContent = err.message;
  } finally {
    button.disabled = false;
  }
};
load().catch((e) => toast(e.message));
