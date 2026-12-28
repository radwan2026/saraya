import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';
import { checkDigitOk, cleanCode, codeKey, latinDigits, parsePrice } from './codes.js';
import { buildProduct, FIELDS } from './csv.js';
import { clientIp, HttpError, limiter, readBody, readJson, sendFile, sendJson, TYPES, wrap } from './http.js';
import { previewFile, readPriceFile } from './import.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MODULES = join(ROOT, 'node_modules');
export const PUBLIC = join(ROOT, 'public');
// قائمة صريحة بالملفات المتاحة، فلا مجال لقراءة ملف خارجها
const FONT = join(MODULES, '@fontsource-variable/readex-pro/files');
const DISPLAY = join(MODULES, '@fontsource-variable/alexandria/files');
const STATIC = {
  '/': join(ROOT, 'public/index.html'),
  '/admin': join(ROOT, 'public/admin.html'),
  '/samples': join(ROOT, 'public/samples.html'),
  '/about': join(ROOT, 'public/about.html'),
  '/poster': join(ROOT, 'public/poster.html'),
  '/vendor/display-arabic.woff2': join(DISPLAY, 'alexandria-arabic-wght-normal.woff2'),
  '/vendor/display-latin.woff2': join(DISPLAY, 'alexandria-latin-wght-normal.woff2'),
  '/vendor/zxing.js': join(MODULES, 'zxing-wasm/dist/iife/reader/index.js'),
  '/vendor/zxing_reader.wasm': join(MODULES, 'zxing-wasm/dist/reader/zxing_reader.wasm'),
  '/vendor/font-arabic.woff2': join(FONT, 'readex-pro-arabic-wght-normal.woff2'),
  '/vendor/font-latin.woff2': join(FONT, 'readex-pro-latin-wght-normal.woff2'),
};
for (const f of ['app.js', 'admin.js', 'samples.js', 'about.js', 'poster.js', 'login.js', 'platform.js', 'style.css', 'about.css', 'admin.css', 'sw.js', 'manifest.webmanifest',
  'img/logo.webp', 'img/mark.webp', 'img/word.webp', 'img/icon-180.png', 'img/icon-192.png', 'img/icon-512.png',
  'img/screen-price.webp', 'img/screen-offers.webp', 'img/screen-cart.webp', 'img/screen-admin.webp',
  'img/shopper.webp', 'img/poster.webp', 'img/fly-can.webp', 'img/fly-juice.webp', 'img/fly-pepper.webp', 'img/fly-chips.webp', 'img/fly-apple.webp',
  'img/step-1.webp', 'img/step-2.webp', 'img/step-3.webp']) {
  STATIC[`/${f}`] = join(ROOT, 'public', f);
}
// خط جنات مرخّص، فلا يُرفع إلى المستودع العام. دونه تستخدم الصفحة الخط البديل
for (const f of ['fonts/jannat-regular.woff2', 'fonts/jannat-bold.woff2']) {
  if (existsSync(join(ROOT, 'public', f))) STATIC[`/${f}`] = join(ROOT, 'public', f);
}

const wasm = await readFile(join(MODULES, 'zxing-wasm/dist/writer/zxing_writer.wasm'));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) } });

/** ينتج SVG قابلًا للتكبير: بدون viewBox يقص المتصفح الرمز بدل تغيير حجمه */
async function barcodeSvg(text, options) {
  const { svg } = await writeBarcode(text, options);
  if (/<svg[^>]*viewBox/.test(svg)) return svg;
  return svg.replace(/<svg([^>]*?)width="([\d.]+)"([^>]*?)height="([\d.]+)"/, '<svg viewBox="0 0 $2 $4"$1width="$2"$3height="$4"');
}

const PAGES = ['/', '/admin', '/poster'];

/**
 * خادم محل واحد ببياناته. requireAdmin يرمي خطأً إن لم يكن الطلب من إدارته.
 * shop: للمحل المشترك فقط، وفيه حالة اشتراكه
 */
export function createHandler({ store, config: base, requireAdmin, demo = false, publicUrl, hosted = false, shop = null }) {
  // إعدادات المنصة تتقدّم على config.js
  const getConfig = () => ({ ...base, ...store.settings });
  let config = getConfig();
  const reports = limiter(30, 60000);
  const isOpen = () => !shop || ['active', 'grace'].includes(shop.status());

  const codeOrFail = (raw) => {
    const code = cleanCode(raw);
    if (!code) throw new HttpError(400, 'رقم الباركود غير صالح');
    return code;
  };

  /** خيارات الاستيراد من الرابط: الورقة، وصف العناوين، وتوزيع الأعمدة */
  function importOptions(params) {
    const int = (name, min) => {
      if (!params.has(name)) return undefined;
      const n = Number(params.get(name));
      if (!Number.isInteger(n) || n < min || n > 1e6) throw new HttpError(400, 'طلب غير صالح');
      return n;
    };
    const options = { sheet: int('sheet', 0), header: int('header', -1), decimals: config.currencyDecimals, currency: config.currency };
    if (params.has('columns')) {
      let columns;
      try {
        columns = JSON.parse(params.get('columns'));
      } catch { /* يُرفض أدناه */ }
      const valid = columns && typeof columns === 'object' && options.header !== undefined
        && Object.entries(columns).every(([f, i]) => FIELDS.includes(f) && Number.isInteger(i) && i >= 0);
      if (!valid) throw new HttpError(400, 'توزيع الأعمدة غير صالح');
      options.columns = columns;
    }
    return options;
  }

  async function route(req, res, url) {
    const path = url.pathname;
    const is = (method, p) => req.method === method && path === p;

    if (is('GET', '/api/config')) {
      return { storeName: config.storeName, currency: config.currency, decimals: config.currencyDecimals, updatedAt: store.updatedAt, demo, contactWhatsapp: config.contactWhatsapp || null, open: isOpen() };
    }
    if (shop && is('GET', '/manifest.webmanifest')) {
      const manifest = JSON.parse(await readFile(STATIC['/manifest.webmanifest'], 'utf8'));
      const start = `/s/${shop.slug}`;
      return { ...manifest, id: start, start_url: start, name: `${config.storeName} (سعّرلي)`, short_name: config.storeName };
    }
    if (!isOpen()) {
      if (/^\/api\/(product\/|offers$|prices$|reports$)/.test(path)) throw new HttpError(403, 'خدمة سعّرلي متوقفة مؤقتًا في هذا المحل', { closed: true });
      if (path.startsWith('/api/admin/') && req.method !== 'GET') {
        await requireAdmin(req, res);
        throw new HttpError(403, 'اشتراك المحل متوقف. جدّده لتتمكن من التعديل', { closed: true });
      }
    }
    if (req.method === 'GET' && path.startsWith('/api/product/')) {
      let raw;
      try {
        raw = decodeURIComponent(path.slice('/api/product/'.length));
      } catch {
        throw new HttpError(400, 'رقم الباركود غير صالح');
      }
      const code = codeOrFail(raw);
      const product = store.scan(code);
      if (!product) throw new HttpError(404, 'المنتج غير موجود', { code, looksValid: checkDigitOk(code) });
      const related = product.category ? store.offers({ category: product.category, except: code, limit: 3 }) : [];
      return { product, related, updatedAt: store.updatedAt };
    }
    if (is('GET', '/api/offers')) return { items: store.offers(), updatedAt: store.updatedAt };
    if (is('POST', '/api/prices')) {
      const { codes } = await readJson(req);
      if (!Array.isArray(codes) || codes.length > 300) throw new HttpError(400, 'طلب غير صالح');
      return {
        items: codes.map((raw) => {
          const code = cleanCode(raw);
          return code && store.lookup(code);
        }),
        updatedAt: store.updatedAt,
      };
    }
    if (is('POST', '/api/reports')) {
      const ip = clientIp(req, hosted);
      if (reports.full(ip)) throw new HttpError(429, 'بلاغات كثيرة، حاول بعد دقيقة');
      reports.hit(ip);
      const body = await readJson(req);
      let price;
      try {
        price = parsePrice(body.shelfPrice, config.currencyDecimals);
      } catch (e) {
        throw new HttpError(400, e.message);
      }
      if (!store.addReport(codeOrFail(body.code), price)) throw new HttpError(404, 'المنتج غير موجود');
      return { ok: true };
    }
    if (is('GET', '/api/samples')) {
      if (!demo) throw new HttpError(404, 'متاح في وضع التجربة فقط');
      const codes = ['9990000000012', '9990000000029', '9990000000036', '9990000000043', '2000101012504', '9990000009992'];
      return Promise.all(codes.map(async (code) => ({
        code,
        name: store.lookup(code)?.name ?? 'منتج غير مسجّل',
        svg: await barcodeSvg(code, { format: 'EAN13', scale: 3, addHRT: true }),
      })));
    }

    if (is('GET', '/api/qr')) {
      const link = publicUrl(req);
      return { url: link, svg: await barcodeSvg(link, { format: 'QRCode', scale: 8 }) };
    }
    if (path.startsWith('/api/admin/')) {
      await requireAdmin(req, res);
      if (is('GET', '/api/admin/stats')) return store.stats();
      if (is('GET', '/api/admin/account')) return { shop: shop?.account() ?? null };
      if (is('POST', '/api/admin/preview')) {
        const options = importOptions(url.searchParams);
        const body = await readBody(req, 30 * 1024 * 1024);
        try {
          return previewFile(body, options);
        } catch (e) {
          throw new HttpError(400, e.message);
        }
      }
      if (is('GET', '/api/admin/products')) {
        const page = Math.max(0, Math.trunc(Number(url.searchParams.get('page'))) || 0);
        return store.search(url.searchParams.get('q') ?? '', page, { offersOnly: url.searchParams.get('offers') === '1' });
      }
      if (is('POST', '/api/admin/products')) {
        const { originalCode, ...values } = await readJson(req);
        try {
          const warnings = [];
          const product = buildProduct((f) => String(values[f] ?? '').trim(), {
            decimals: config.currencyDecimals, currency: config.currency, warn: (m) => warnings.push(m),
          });
          store.saveProduct(product, originalCode && codeOrFail(originalCode));
          return { product, warnings };
        } catch (e) {
          throw e instanceof HttpError ? e : new HttpError(400, e.message);
        }
      }
      if (is('POST', '/api/admin/image')) {
        // المتصفح يصغّر الصورة قبل رفعها. code اختياري: يضعها على المنتج مباشرة
        const code = url.searchParams.has('code') && codeOrFail(url.searchParams.get('code'));
        const data = await readBody(req, 1024 * 1024);
        store.sync(true);
        if (code && !store.products.has(codeKey(code))) throw new HttpError(404, 'المنتج غير موجود');
        let image;
        try {
          image = store.addImage(data);
        } catch (e) {
          throw e.code ? e : new HttpError(400, e.message);
        }
        if (code) store.setImage(code, image);
        return { image };
      }
      if (is('POST', '/api/admin/products/delete')) {
        if (!store.removeProduct(codeOrFail((await readJson(req)).code))) throw new HttpError(404, 'المنتج غير موجود');
        return { ok: true };
      }
      if (is('POST', '/api/admin/settings')) {
        const body = await readJson(req);
        const text = (name, max) => String(body[name] ?? '').trim().slice(0, max);
        const settings = { storeName: text('storeName', 60), currency: text('currency', 20), contactWhatsapp: latinDigits(text('contactWhatsapp', 30)).replace(/[\s+()-]/g, '').replace(/^00/, '') };
        if (!settings.storeName || !settings.currency) throw new HttpError(400, 'اكتب اسم السوق والعملة');
        if (settings.contactWhatsapp && !/^[1-9]\d{7,14}$/.test(settings.contactWhatsapp)) {
          throw new HttpError(400, 'اكتب رقم واتساب مع رمز الدولة، مثل 218910000000');
        }
        store.saveSettings(settings);
        return settings;
      }
      if (is('POST', '/api/admin/import')) {
        const options = importOptions(url.searchParams);
        let result;
        const body = await readBody(req, 30 * 1024 * 1024);
        try {
          result = await readPriceFile(body, options);
        } catch (e) {
          throw new HttpError(400, e.message);
        }
        const { products, fields, errors, warnings } = result;
        const summary = {
          imported: products.length, errorCount: errors.length, errors: errors.slice(0, 50),
          warningCount: warnings.length, warnings: warnings.slice(0, 50),
        };
        if (!products.length) throw new HttpError(400, 'لا يوجد أي منتج صالح، ولم تتغير الأسعار', summary);
        // سعر واحد لكل المنتجات يعني غالبًا أن العمود المختار ليس عمود السعر
        const prices = new Map();
        for (const p of products) prices.set(p.price, (prices.get(p.price) ?? 0) + 1);
        const [common, times] = [...prices].reduce((a, b) => (b[1] > a[1] ? b : a));
        if (products.length >= 20 && times / products.length > 0.9 && url.searchParams.get('samePrice') !== '1') {
          throw new HttpError(409, `${times} من ${products.length} منتج سعرها ${(common / 10 ** config.currencyDecimals).toFixed(config.currencyDecimals)} ${config.currency}. يبدو أن عمود السعر المختار غير صحيح`, { samePrice: true });
        }
        if (url.searchParams.get('mode') === 'merge') return { ...summary, ...store.mergeCatalog(products, fields) };
        // ملف ناقص يمسح أسعار السوق، فنطلب التأكيد عند انخفاض كبير
        if (products.length < store.products.size / 2 && url.searchParams.get('force') !== '1') {
          throw new HttpError(409, `الملف فيه ${products.length} منتج فقط، والمسجّل الآن ${store.products.size}`, summary);
        }
        store.replaceCatalog(store.keepImages(products));
        return summary;
      }
      const m = /^\/api\/admin\/reports\/([\w-]+)\/resolve$/.exec(path);
      if (m && req.method === 'POST') {
        if (!store.resolveReport(m[1])) throw new HttpError(404, 'البلاغ غير موجود');
        return { ok: true };
      }
    }
    throw new HttpError(404, 'غير موجود');
  }

  return wrap(async (req, res, url) => {
    const path = url.pathname;
    const file = Object.hasOwn(STATIC, path) && (!shop || PAGES.includes(path)) && ['GET', 'HEAD'].includes(req.method) && STATIC[path];
    if (file) {
      if (['/admin', '/poster'].includes(path)) await requireAdmin(req, res);
      return sendFile(req, res, file, { cache: path.startsWith('/vendor/') ? 'public, max-age=86400' : 'no-cache' });
    }
    if (path.startsWith('/api/image/') && req.method === 'GET') {
      const name = path.slice('/api/image/'.length);
      const data = store.image(name);
      if (!data) throw new HttpError(404, 'غير موجود');
      // الاسم بصمة المحتوى، فلا يتغير الملف أبدًا
      res.writeHead(200, { 'Content-Type': TYPES[extname(name)], 'Cache-Control': 'public, max-age=31536000, immutable' });
      return res.end(data);
    }
    store.sync(req.method === 'POST');
    config = getConfig();
    sendJson(res, 200, await route(req, res, url));
  });
}
