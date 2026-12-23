import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createHandler } from '../src/app.js';
import { checkDigitOk, codeKey, parsePrice } from '../src/codes.js';
import { decodeText, readProducts } from '../src/csv.js';
import { Store } from '../src/store.js';

const scaleBarcodes = [{ prefix: '20', type: 'weight' }, { prefix: '21', type: 'price', decimals: 2 }];
const HEAD = 'الباركود,اسم المنتج,السعر,سعر العرض,نهاية العرض,الوحدة\n';
const CSV = `${HEAD}9990000000012,حليب,6.50,5.75,2026-12-31,قطعة\n9990000000029,أرز,42,,,قطعة\n00101,تفاح,9.00,,,كجم\n`;
const products = readProducts(CSV, 2).products;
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

test('CSV: الصفوف الخاطئة تُرفض دون إسقاط الباقي', () => {
  const r = readProducts(`${HEAD}6.28E+12,أ,1,,,\n123,"جبن ""بلدي"", 500 غ",4,9,,\n123,جبن,5,,,\n124,خبز,0,,,\n125,شاي,3,2,2026-02-30,\n`, 2);
  assert.deepEqual(r.errors.map((e) => e.line), [2, 5, 6]);
  assert.equal(r.products.length, 1);
  assert.equal(r.products[0].price, 500);
  assert.equal(r.warnings.length, 2);
  assert.throws(() => readProducts('a,b\n1,2', 2), /أعمدة ناقصة/);
});

test('CSV: ترميز Windows-1256 وفاصل ;', () => {
  const head = Buffer.from([0xc7, 0xe1, 0xc8, 0xc7, 0xd1, 0xdf, 0xe6, 0xcf]); // الباركود
  const text = decodeText(Buffer.concat([head, Buffer.from(';name;price\r\n77;x;12,5\r\n')]));
  assert.equal(readProducts(text, 2).products[0].price, 1250);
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
before(async () => {
  const config = { storeName: 'س', currency: 'د', currencyDecimals: 2 };
  server = http.createServer(createHandler({ store, config, adminPassword: 'pw', publicUrl: 'http://x/' }));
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
  assert.match((await (await fetch(`${base}/api/admin/qr`, { headers: auth })).json()).svg, /<svg[^>]*viewBox/);
});
