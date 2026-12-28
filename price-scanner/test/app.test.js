import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { checkDigitOk, codeKey, parsePrice } from '../src/codes.js';
import { readPriceFile } from '../src/import.js';
import { strToU8, zipSync } from 'fflate';
import { writeBarcode } from 'zxing-wasm/writer';
import { createPlatform } from '../src/platform.js';
import { extend, Shops } from '../src/shops.js';
import { Store } from '../src/store.js';

const scaleBarcodes = [{ prefix: '20', type: 'weight' }, { prefix: '21', type: 'price', decimals: 2 }];
const HEAD = 'الباركود,اسم المنتج,السعر,سعر العرض,نهاية العرض,الوحدة\n';
const CSV = `${HEAD}9990000000012,حليب,6.50,5.75,2026-12-31,قطعة\n9990000000029,أرز,42,,,قطعة\n00101,تفاح,9.00,,,كجم\n`;
const read = (data) => readPriceFile(Buffer.from(data), { decimals: 2 });
const { products } = await read(CSV);
const newStore = (o = {}) => {
  const s = new Store({ scaleBarcodes, ...o });
  s.replaceCatalog(products);
  return s;
};

test('الأسعار تُقرأ بدقة ويُرفض الملتبس', () => {
  assert.equal(parsePrice('6.5', 2), 650);
  assert.equal(parsePrice('٦٫٧٥', 2), 675);
  assert.equal(parsePrice('1,250.50', 2), 125050);
  assert.equal(parsePrice('12,5', 2), 1250);
  assert.equal(parsePrice('1.250', 3), 1250);
  assert.equal(parsePrice('5.500', 2), 550);
  for (const bad of ['1,250', '1.255', '-3', '', 'abc']) assert.throws(() => parsePrice(bad, 2), undefined, bad);
});

test('الباركود: خانة التحقق والأصفار البادئة', () => {
  assert.ok(checkDigitOk('4006381333931'));
  assert.ok(!checkDigitOk('4006381333932'));
  assert.ok(checkDigitOk('036000291452'));
  assert.equal(codeKey('0036000291452'), codeKey('036000291452'));
});

test('CSV: الصفوف الخاطئة تُرفض دون إسقاط الباقي', async () => {
  const r = await read(`${HEAD}6.28E+12,أ,1,,,\n123,"جبن ""بلدي"", 500 غ",4,9,,\n123,جبن,5,,,\n124,خبز,0,,,\n125,شاي,3,2,2026-02-30,\n`);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 5, 6]);
  assert.equal(r.products.length, 1);
  assert.equal(r.products[0].price, 500);
  assert.equal(r.warnings.length, 2);
  await assert.rejects(read('a,b\n1,2'), /أعمدة ناقصة/);
});

test('CSV: ترميز Windows-1256 وفاصل ;', async () => {
  const head = Buffer.from([0xc7, 0xe1, 0xc8, 0xc7, 0xd1, 0xdf, 0xe6, 0xcf]); // الباركود
  const file = Buffer.concat([head, Buffer.from(';name;price\r\n77;x;12,5\r\n')]);
  assert.equal((await read(file)).products[0].price, 1250);
});

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relsXml = (list) => `<Relationships>${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
async function xlsx(rows, extra = {}) {
  const files = {
    'xl/workbook.xml': '<workbook><sheets><sheet name="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relsXml([['rId1', 'worksheet', 'worksheets/sheet1.xml']]),
    'xl/worksheets/sheet1.xml': `<x:worksheet><x:sheetData>${rows}</x:sheetData></x:worksheet>`,
    ...extra,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
}
const cell = (ref, v) => (typeof v === 'number'
  ? `<x:c r="${ref}"><x:v>${v}</x:v></x:c>` : `<x:c r="${ref}" t="inlineStr"><x:is><x:t>${v}</x:t></x:is></x:c>`);

test('Excel: أرقام وعملة وتاريخ وخلايا فارغة', async () => {
  const head = ['الباركود', 'اسم المنتج ', 'السعر', 'سعر العرض', 'نهاية العرض'].map((h, i) => cell(`${'ABCDE'[i]}1`, h)).join('');
  const r = await read(await xlsx(`<x:row r="1">${head}</x:row>
    <x:row r="2">${cell('A2', 6240000669027)}${cell('B2', 'شاي &amp; سكر')}${cell('C2', '23 دينار')}<x:c r="D2" s="1"/></x:row>
    <x:row r="4">${cell('A4', 77)}${cell('B4', 'خبز')}<x:c r="C4"><x:v>5.7499999999999996</x:v></x:c>${cell('D4', 5)}${cell('E4', 46387)}</x:row>
    <x:row r="5">${cell('A5', 78)}${cell('B5', 'جبن')}${cell('C5', '23 دولار')}</x:row>`));
  assert.deepEqual(r.products.map((p) => [p.code, p.name, p.price, p.offerUntil]), [['6240000669027', 'شاي & سكر', 2300, undefined], ['77', 'خبز', 575, '2026-12-31']]);
  assert.deepEqual(r.errors.map((e) => e.line), [5]);
});

test('Excel: قراءة الباركود من صورة', async () => {
  const png = new Uint8Array(await (await writeBarcode('6240000669027', { format: 'EAN13', scale: 4 })).image.arrayBuffer());
  const anchor = (row) => `<xdr:oneCellAnchor><xdr:from><xdr:col>2</xdr:col><xdr:row>${row}</xdr:row></xdr:from><xdr:pic><a:blip r:embed="rId1"/></xdr:pic></xdr:oneCellAnchor>`;
  const r = await read(await xlsx(`<x:row r="1">${cell('A1', 'اسم المنتج')}${cell('B1', 'السعر')}${cell('C1', 'صورة الباركود')}</x:row>
    <x:row r="2">${cell('A2', 'ماء')}${cell('B2', 1)}</x:row><x:row r="3">${cell('A3', 'كريمة')}${cell('B3', 2)}</x:row>`, {
    'xl/worksheets/_rels/sheet1.xml.rels': relsXml([['rId1', 'drawing', '../drawings/drawing1.xml']]),
    'xl/drawings/drawing1.xml': `<xdr:wsDr>${anchor(1)}</xdr:wsDr>`,
    'xl/drawings/_rels/drawing1.xml.rels': relsXml([['rId1', 'image', '../media/image1.png']]),
    'xl/media/image1.png': png,
  }));
  assert.deepEqual(r.products.map((p) => [p.code, p.name]), [['6240000669027', 'ماء']]);
  assert.match(r.errors[0].message, /الباركود ناقص/);
});

test('Excel: الملف التالف أو القديم يُرفض برسالة واضحة', async () => {
  await assert.rejects(read('PK\x03\x04junk'), /تالف/);
  await assert.rejects(read([0xd0, 0xcf, 0x11, 0xe0, 1]), /xls/);
});

test('العرض ينتهي بعد آخر يوم فيه', () => {
  assert.equal(newStore({ now: () => new Date(2026, 11, 31, 23) }).lookup('9990000000012').price, 575);
  assert.equal(newStore({ now: () => new Date(2027, 0, 1) }).lookup('9990000000012').price, 650);
});

test('باركود الميزان', () => {
  const s = newStore();
  const w = s.lookup('2000101012504'); // 1.250 كجم × 9.00
  assert.equal(w.grams, 1250);
  assert.equal(w.price, 1125);
  assert.equal(s.lookup('2100101008757').price, 875);
  assert.equal(s.lookup('2000101012505'), null, 'خانة تحقق خاطئة');
  assert.equal(s.lookup('101').sold, 'per-kg');
  assert.equal(s.addReport('2000101012504', 850).systemPrice, 900, 'المقارنة بسعر الكيلو');
});

test('البيانات تبقى بعد إعادة التشغيل', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prices-'));
  try {
    const s = newStore({ dir });
    s.scan('9990000000012');
    s.scan('9990000009992');
    s.flush();
    const again = new Store({ dir, scaleBarcodes });
    assert.equal(again.lookup('9990000000029').price, 4200);
    assert.equal(again.stats().totalScans, 1);
    assert.equal(again.stats().missing[0].code, '9990000009992');
    assert.throws(() => new Store({ dir, currencyDecimals: 3 }), /currencyDecimals/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

let server, base;
const store = newStore();
let today = new Date(2027, 0, 31, 12);
const shops = new Shops({ now: () => new Date(today) });
before(async () => {
  const config = { storeName: 'س', currency: 'د', currencyDecimals: 2 };
  server = http.createServer(createPlatform({ store, shops, config, adminPassword: 'pw', publicUrl: () => 'http://x/' }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const auth = { Authorization: `Basic ${Buffer.from('a:pw').toString('base64')}` };
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', body, headers });

test('واجهة المتسوق', async () => {
  assert.equal((await (await fetch(`${base}/api/product/9990000000029`)).json()).product.price, 4200);
  assert.equal((await fetch(`${base}/api/product/9990000009992`)).status, 404);
  assert.equal((await fetch(`${base}/api/product/%E0%A4%A`)).status, 400);
  assert.equal((await post('/api/reports', JSON.stringify({ code: '9990000000029', shelfPrice: '40' }))).status, 200);
  assert.equal((await post('/api/reports', 'null')).status, 400);
  assert.equal(store.stats().reports[0].shelfPrice, 4000);
  assert.equal((await fetch(`${base}/api/samples`)).status, 404);
  for (const p of ['/config.js', '/../server.js', '/data/catalog.json', '/constructor']) assert.equal((await fetch(base + p)).status, 404);
});

test('الإدارة محمية، والاستيراد لا يمسح الأسعار بالخطأ', async () => {
  assert.equal((await fetch(`${base}/admin`)).status, 401);
  assert.equal((await fetch(`${base}/api/admin/stats`)).status, 401);
  assert.equal((await post('/api/admin/import', CSV, auth)).status, 403);
  const admin = { ...auth, 'X-Admin': '1' };
  const one = `${HEAD}9990000000012,حليب,7,,,\n`;
  assert.equal((await post('/api/admin/import', HEAD, admin)).status, 400);
  assert.equal((await post('/api/admin/import', one, admin)).status, 409);
  assert.equal(store.products.size, 3);
  assert.equal((await post('/api/admin/import?force=1', one, admin)).status, 200);
  assert.equal(store.lookup('9990000000012').price, 700);
  assert.match((await (await fetch(`${base}/api/qr`)).json()).svg, /<svg[^>]*viewBox/);
});

test('العروض: السارية فقط، والإعلان أولًا', async () => {
  const s = new Store({ now: () => new Date(2026, 11, 20) });
  s.replaceCatalog((await read(`الباركود,الاسم,السعر,سعر العرض,نهاية العرض,القسم,مميز
1,أ,10,9,,ق,
2,ب,10,5,,ق,
3,ج,10,5,2026-12-19,ق,
4,د,10,,,ق,نعم
5,هـ,10,,,ق,لا
6,و,10,1,,غ,`)).products);
  assert.deepEqual(s.offers().map((p) => p.code), ['4', '6', '2', '1']);
  assert.deepEqual(s.offers({ category: 'ق', except: '2' }).map((p) => p.code), ['4', '1']);
  s.scan('1');
  assert.deepEqual(s.stats().week.at(-1), { date: '2026-12-20', count: 1 });
});

test('الصفحات العامة متاحة والملصق للإدارة فقط', async () => {
  for (const p of ['/', '/about', '/img/logo.webp', '/vendor/display-arabic.woff2', '/api/offers']) assert.equal((await fetch(base + p)).status, 200, p);
  assert.equal((await fetch(`${base}/poster`)).status, 401);
});

test('أي ملف: يُقترح توزيع الأعمدة ولا يُستورد دون موافقة', async () => {
  const { previewFile } = await import('../src/import.js');
  const file = Buffer.from('تقرير الأصناف,,,,\nم,المادة الغذائية,سعر الشراء,القيمة,الرمز الدولي\n1,شاي,2.5,3.5,6240000669027\n2,سكر ناعم,1.5,2,8681655741443\n');
  const p = previewFile(file, {});
  assert.equal(p.header, 1);
  assert.deepEqual(p.columns, { barcode: 4, price: 3, name: 1 });
  assert.equal(p.guessed.length, 3);
  assert.equal(p.rows, 2);
  await assert.rejects(read(file), /أعمدة ناقصة/);
  const r = await readPriceFile(file, { decimals: 2, header: p.header, columns: p.columns });
  assert.deepEqual(r.products.map((x) => [x.name, x.price]), [['شاي', 350], ['سكر ناعم', 200]]);
  const bare = previewFile(Buffer.from('6240000669027,شاي,3\n8681655741443,سكر,2\n'), {});
  assert.deepEqual([bare.header, bare.columns], [-1, { barcode: 0, price: 2, name: 1 }]);
});

test('ملف منظومة كاشير: العلامة الثابتة لا تُقترح سعرًا، والسعر الواحد يحتاج إلى تأكيد', async () => {
  const { previewFile } = await import('../src/import.js');
  const row = (i) => `${i},999000${String(i).padStart(4, '0')},منتج رقم ${i},${i % 5 ? 0 : i},${i % 5 ? 0 : i + 1},1,1073`;
  const file = Buffer.from(['id,item_code,descR,price1,price2,UpdatePriceTag,auto_m', ...Array.from({ length: 40 }, (_, i) => row(i + 1))].join('\n'));
  const p = previewFile(file, {});
  assert.deepEqual(p.columns, { barcode: 1, name: 2 });
  assert.equal(p.priced[4], 8);
  const admin = { ...auth, 'X-Admin': '1' };
  const send = (price, extra = '') => post(`/api/admin/import?mode=merge&header=0&columns=${encodeURIComponent(JSON.stringify({ barcode: 1, name: 2, price }))}${extra}`, file, admin);
  const before = store.products.size;
  const wrong = await send(5);
  assert.equal(wrong.status, 409);
  assert.equal((await wrong.json()).samePrice, true);
  assert.equal(store.products.size, before);
  assert.equal((await (await send(4)).json()).added, 8);
  assert.equal((await send(5, '&samePrice=1')).status, 200);
});

test('الدمج يحدّث السعر ويحفظ ما ليس في الملف', () => {
  const s = new Store();
  s.replaceCatalog([{ code: '1', name: 'أ', price: 1000, unit: 'kg', category: 'ق', offerPrice: 800 }, { code: '2', name: 'ب', price: 5, unit: 'piece' }]);
  const r = s.mergeCatalog([{ code: '01', name: 'أ', price: 700, unit: 'piece' }, { code: '3', name: 'ج', price: 9, unit: 'piece' }], ['barcode', 'name', 'price']);
  assert.deepEqual(r, { added: 1, updated: 1 });
  assert.equal(s.products.size, 3);
  const p = s.lookup('1');
  assert.deepEqual([p.price, p.category, p.sold], [700, 'ق', 'per-kg'], 'العرض الأعلى من السعر الجديد لا يُطبَّق');
});

test('المنصة: إضافة منتج وتعديله وحذفه والإعدادات', async () => {
  const send = async (path, body) => {
    const res = await post(`/api/admin/${path}`, JSON.stringify(body), { ...auth, 'X-Admin': '1' });
    return [res.status, await res.json()];
  };
  const tea = { barcode: '9990000009992', name: 'شاي', price: '٣٫٥' };
  store.scan('9990000009992');
  assert.equal((await send('products', tea))[0], 200);
  assert.equal(store.stats().missing.length, 0, 'المنتج المعرّف يخرج من النواقص');
  assert.equal((await (await fetch(`${base}/api/product/9990000009992`)).json()).product.price, 350);
  assert.match((await send('products', tea))[1].error, /مسجّل باسم/);
  assert.equal((await send('products', { ...tea, price: '4', barcode: '8681655741443', originalCode: '9990000009992' }))[0], 200);
  assert.equal(store.lookup('9990000009992'), null);
  assert.equal(store.search('شاي', 0).total, 1);
  assert.equal((await send('products/delete', { code: '8681655741443' }))[0], 200);
  assert.equal((await send('products', { ...tea, price: '' }))[0], 400);
  assert.equal((await send('settings', { storeName: 'سوق', currency: 'دينار', contactWhatsapp: '+218 91-000 0000' }))[1].contactWhatsapp, '218910000000');
  assert.equal((await (await fetch(`${base}/api/config`)).json()).storeName, 'سوق');
  assert.equal((await send('settings', { storeName: 'سوق', currency: 'دينار', contactWhatsapp: '0910' }))[0], 400);
  assert.equal((await fetch(`${base}/api/admin/products`)).status, 401);
  assert.equal((await post('/api/admin/preview?columns=x', CSV, { ...auth, 'X-Admin': '1' })).status, 400);
});

test('نسختان من التطبيق تريان الأسعار نفسها', () => {
  const dir = mkdtempSync(join(tmpdir(), 'prices-'));
  try {
    const a = newStore({ dir });
    const b = new Store({ dir, scaleBarcodes });
    a.saveProduct({ code: '55', name: 'جديد', price: 300, unit: 'piece' });
    a.saveSettings({ storeName: 'سوق ب' });
    assert.equal(b.lookup('55'), null);
    b.sync();
    assert.equal(b.lookup('55').price, 300);
    assert.equal(b.settings.storeName, 'سوق ب');
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('مدة الاشتراك: نهاية الشهر والتجربة', () => {
  assert.equal(extend('2027-01-31', '1'), '2027-02-28');
  assert.equal(extend('2027-11-30', '3'), '2028-02-29');
  assert.equal(extend('2027-12-25', '14d'), '2028-01-08');
});

test('المحلات المشتركة: عزل البيانات والدخول وانتهاء الاشتراك', async () => {
  const owner = { ...auth, 'X-Admin': '1' };
  const X = { 'X-Admin': '1' };
  const make = async (body) => {
    const r = await post('/api/platform/shops', JSON.stringify({ period: '1', ...body }), owner);
    return [r.status, await r.json()];
  };
  const login = async (slug, password) => {
    const r = await post(`/s/${slug}/api/login`, JSON.stringify({ password }), X);
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };
  const price = async (prefix, code) => (await fetch(`${base}${prefix}/api/product/${code}`)).status;

  assert.equal((await fetch(`${base}/platform`)).status, 401);
  assert.equal((await fetch(`${base}/api/platform/shops`)).status, 401);
  assert.equal((await post('/api/platform/shops', '{}', auth)).status, 403);
  const [, a] = await make({ name: 'النور', slug: 'Alnoor' });
  const [, b] = await make({ name: 'الأمل', slug: 'alamal' });
  assert.equal(a.shop.paidUntil, '2027-02-28');
  assert.equal((await make({ name: 'مكرر', slug: 'alnoor' }))[0], 409);
  for (const slug of ['a', '../x', 'a b', '-ab', 'نور']) assert.equal((await make({ name: 'س', slug }))[0], 400, slug);
  assert.ok(!JSON.stringify(await (await fetch(`${base}/api/platform/shops`, { headers: auth })).json()).includes('hash'));

  assert.equal((await login('alnoor', b.password)).status, 401);
  const inA = { ...X, Cookie: (await login('alnoor', a.password)).cookie };
  assert.match(await (await fetch(`${base}/s/alnoor/admin`)).text(), /id="login"/);
  assert.match(await (await fetch(`${base}/s/alnoor/admin`, { headers: inA })).text(), /id="page-import"/);

  // الاستيراد بالعناوين التي ذكرها صاحب المنصة: اسم المنتج، كود المنتج، السعر
  const file = 'اسم المنتج,كود المنتج,السعر\nعصير,6240000669027,2.5\n';
  assert.equal((await post('/s/alnoor/api/admin/import', file)).status, 401);
  assert.equal((await post('/s/alnoor/api/admin/import', file, owner)).status, 401, 'دخول المالك لا يعمل داخل المحل دون جلسة');
  assert.equal((await post('/s/alnoor/api/admin/import', file, { Cookie: inA.Cookie })).status, 403);
  assert.equal((await post('/s/alnoor/api/admin/import', file, inA)).status, 200);
  assert.deepEqual([await price('/s/alnoor', '6240000669027'), await price('/s/alamal', '6240000669027'), await price('', '6240000669027')], [200, 404, 404]);
  // جلسة محل لا تفتح محلًا آخر ولا إدارة المنصة
  for (const p of ['/s/alamal/api/admin/stats', '/api/admin/stats', '/api/platform/shops']) assert.equal((await fetch(base + p, { headers: inA })).status, 401, p);
  assert.equal((await (await fetch(`${base}/s/alnoor/api/qr`)).json()).url, 'http://x/s/alnoor');
  assert.equal((await (await fetch(`${base}/s/alnoor/manifest.webmanifest`)).json()).start_url, '/s/alnoor');
  assert.equal((await (await fetch(`${base}/s/alnoor/api/config`)).json()).storeName, 'النور');
  assert.equal((await fetch(`${base}/s/none`)).status, 404);

  // المهلة ثم التوقف ثم التجديد
  today = new Date(2027, 2, 3, 12);
  assert.equal(await price('/s/alnoor', '6240000669027'), 200);
  today = new Date(2027, 2, 4, 12);
  assert.equal(await price('/s/alnoor', '6240000669027'), 403);
  assert.equal((await post('/s/alnoor/api/prices', '{"codes":["6240000669027"]}')).status, 403);
  assert.equal((await post('/s/alnoor/api/admin/import', file, inA)).status, 403);
  assert.equal((await (await fetch(`${base}/s/alnoor/api/admin/account`, { headers: inA })).json()).shop.status, 'expired');
  const renewed = await (await post('/api/platform/shops/alnoor/renew', '{"period":"1"}', owner)).json();
  assert.equal(renewed.shop.paidUntil, '2027-04-04');
  assert.equal(await price('/s/alnoor', '6240000669027'), 200);
  await post('/api/platform/shops/alnoor/suspend', '{"value":true}', owner);
  assert.equal(await price('/s/alnoor', '6240000669027'), 403);
  await post('/api/platform/shops/alnoor/suspend', '{"value":false}', owner);

  // تغيير كلمة المرور ينهي الجلسات السابقة
  assert.equal((await post('/s/alnoor/api/admin/password', '{"password":"short"}', inA)).status, 400);
  assert.equal((await post('/s/alnoor/api/admin/password', '{"password":"long-enough"}', inA)).status, 200);
  assert.equal((await fetch(`${base}/s/alnoor/api/admin/stats`, { headers: inA })).status, 401);
  assert.equal((await login('alnoor', 'long-enough')).status, 200);

  // حذف المحل ثم إنشاء غيره بالرابط نفسه لا يورّث بياناته
  await post('/api/platform/shops/alnoor/remove', '{}', owner);
  assert.equal(await price('/s/alnoor', '6240000669027'), 404);
  await make({ name: 'جديد', slug: 'alnoor' });
  assert.equal(await price('/s/alnoor', '6240000669027'), 404);
  assert.equal((await login('alnoor', 'long-enough')).status, 401);
  for (let i = 0; i < 10; i++) await login('alnoor', 'x');
  assert.equal((await login('alnoor', 'x')).status, 429);
});

test('المحلات تُحفظ على القرص وتراها نسخة أخرى من التطبيق', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'saerli-'));
  try {
    const one = new Shops({ dir });
    const two = new Shops({ dir });
    const { password } = await one.create({ slug: 'noor', name: 'النور', period: '1' });
    assert.equal(two.get('noor').name, 'النور');
    assert.ok(await two.checkPassword('noor', password));
    assert.ok(two.validSession('noor', one.session('noor').token));
    assert.ok(!readFileSync(join(dir, 'shops.json'), 'utf8').includes(password));
    new Store({ dir: one.folder(one.get('noor')) }).replaceCatalog([{ code: '1', name: 'أ', price: 5, unit: 'piece' }]);
    const folder = one.folder(one.get('noor'));
    one.remove('noor');
    assert.equal(two.get('noor'), null);
    assert.ok(existsSync(folder.replace(/shops([\\/])/, 'shops-removed$1')), 'البيانات تُنقل ولا تُمسح');
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('صور المنتجات: الرفع والعزل والبقاء بعد استبدال الملف', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'saerli-'));
  try {
    const s = new Store({ dir });
    s.replaceCatalog([{ code: '012', name: 'أ', price: 5, unit: 'piece' }]);
    const png = Buffer.from('89504e470d0a1a0a00000000', 'hex');
    const image = s.addImage(png);
    assert.equal(s.setImage('12', image).image, image);
    assert.equal(s.lookup('12').image, image);
    assert.deepEqual(new Store({ dir }).image(image.slice(3)), png);
    assert.equal(s.image('../catalog.json'), null);
    assert.throws(() => s.addImage(Buffer.from('<svg onload=alert(1)>')), /صورة/);
    s.replaceCatalog(s.keepImages([{ code: '12', name: 'أ', price: 6, unit: 'piece' }]));
    assert.equal(s.lookup('12').image, image);
  } finally {
    rmSync(dir, { recursive: true });
  }
  const png = Buffer.from('89504e470d0a1a0a11111111', 'hex');
  assert.equal((await post('/api/admin/image', png)).status, 401);
  const admin = { ...auth, 'X-Admin': '1' };
  assert.equal((await post('/api/admin/image?code=777', png, admin)).status, 404);
  assert.equal((await post('/api/admin/image', 'نص', admin)).status, 400);
  const { image } = await (await post('/api/admin/image', png, admin)).json();
  const got = await fetch(`${base}/api/image/${image.slice(3)}`);
  assert.equal(got.headers.get('content-type'), 'image/png');
  assert.equal((await fetch(`${base}/s/alamal/api/image/${image.slice(3)}`)).status, 404);
});
