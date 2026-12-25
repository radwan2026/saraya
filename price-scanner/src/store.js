import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkDigitOk, codeKey, parseScaleCode } from './codes.js';

const MAX_MISSING = 1000;
const MAX_REPORTS = 500;
const MAX_IMAGES = 2000;
const IMAGE_NAME = /^[0-9a-f]{20}\.(webp|jpg|png)$/;
/** صورة رفعها التاجر تُحفظ في المنتج بهذه البادئة، تمييزًا لها عن الرابط والرمز */
const UPLOADED = 'up:';

function imageType(b) {
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.toString('hex', 0, 8) === '89504e470d0a1a0a') return 'png';
  return null;
}

const localDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** الأسعار والنشاط، في الذاكرة مع نسخة على القرص. dir = null يعني بلا حفظ */
export class Store {
  #timer = null;
  #versions = {};
  #checkedAt = 0;
  #memoryImages = new Map(); // لوضع التجربة الذي لا يكتب على القرص

  constructor({ dir = null, scaleBarcodes = [], currencyDecimals = 2, now = () => new Date() } = {}) {
    Object.assign(this, { dir, scaleBarcodes, currencyDecimals, now });
    if (dir) mkdirSync(dir, { recursive: true });
    this.#loadSettings();
    this.#loadCatalog();
    const activity = this.#read('activity.json') ?? { scans: {}, missing: {}, reports: [] };
    this.daily = new Map(Object.entries(activity.daily ?? {})); // عدد عمليات المسح لكل يوم
    this.scans = new Map(Object.entries(activity.scans));
    this.missing = new Map(Object.entries(activity.missing));
    this.reports = activity.reports;
  }

  #loadSettings() {
    this.settings = this.#read('settings.json') ?? {};
  }

  #loadCatalog() {
    const catalog = this.#read('catalog.json') ?? { updatedAt: null, products: [] };
    if (catalog.decimals !== undefined && catalog.decimals !== this.currencyDecimals) {
      throw new Error('تغيّر currencyDecimals بعد استيراد الأسعار. أعد قيمته السابقة، أو احذف catalog.json من مجلد البيانات ثم أعد الاستيراد.');
    }
    this.updatedAt = catalog.updatedAt;
    this.products = new Map(catalog.products.map((p) => [codeKey(p.code), p]));
  }

  #version(name) {
    const stat = statSync(join(this.dir, name), { throwIfNoEntry: false });
    return stat && `${stat.mtimeMs}-${stat.size}-${stat.ino}`;
  }

  /** قد تشغّل الاستضافة أكثر من نسخة من التطبيق، فنقرأ ما حفظته نسخة أخرى. force يتجاوز مهلة الثانية */
  sync(force = false) {
    if (!this.dir || (!force && Date.now() - this.#checkedAt < 1000)) return;
    this.#checkedAt = Date.now();
    if (this.#version('catalog.json') !== this.#versions['catalog.json']) this.#loadCatalog();
    if (this.#version('settings.json') !== this.#versions['settings.json']) this.#loadSettings();
  }

  #read(name) {
    if (!this.dir || !existsSync(join(this.dir, name))) return null;
    this.#versions[name] = this.#version(name);
    return JSON.parse(readFileSync(join(this.dir, name), 'utf8'));
  }

  #write(name, value) {
    if (!this.dir) return;
    const path = join(this.dir, name);
    const temp = `${path}.${process.pid}.tmp`;
    writeFileSync(temp, JSON.stringify(value));
    renameSync(temp, path); // استبدال ذري حتى لا يتلف الملف عند انقطاع الكهرباء
    this.#versions[name] = this.#version(name);
  }

  #touch() {
    if (!this.dir || this.#timer) return;
    this.#timer = setTimeout(() => {
      try {
        this.flush();
      } catch (e) {
        console.error(e); // مثل محل حذفته نسخة أخرى من التطبيق
      }
    }, 1000);
    this.#timer.unref();
  }

  flush() {
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#write('activity.json', {
      scans: Object.fromEntries(this.scans),
      missing: Object.fromEntries(this.missing),
      reports: this.reports,
      daily: Object.fromEntries(this.daily),
    });
  }

  /** يحفظ ما لم يُحفظ بعد */
  close() {
    if (this.#timer) this.flush();
  }

  saveSettings(settings) {
    this.settings = { ...this.settings, ...settings };
    this.#write('settings.json', this.settings);
  }

  /** يضيف الجديد ويحدّث الموجود. الحقول غير الموجودة في الملف (fields) تبقى كما كانت */
  mergeCatalog(products, fields) {
    const all = new Map(this.products);
    let added = 0;
    for (const p of products) {
      const key = codeKey(p.code);
      const old = all.get(key);
      if (!old) added++;
      const kept = Object.fromEntries(Object.entries(old ?? {}).filter(([f]) => !fields.includes(f)));
      const next = { ...kept, ...p };
      if (old && !fields.includes('unit')) next.unit = old.unit;
      all.set(key, next);
    }
    this.replaceCatalog([...all.values()]);
    return { added, updated: products.length - added };
  }

  /** يحفظ منتجًا. originalCode: باركوده قبل التعديل، وغيابه يعني منتجًا جديدًا */
  saveProduct(product, originalCode) {
    const key = codeKey(product.code);
    const oldKey = originalCode && codeKey(originalCode);
    const taken = this.products.get(key);
    if (taken && key !== oldKey) throw new Error(`هذا الباركود مسجّل باسم «${taken.name}»`);
    const all = new Map(this.products);
    if (oldKey) all.delete(oldKey);
    all.set(key, product);
    this.replaceCatalog([...all.values()]);
  }

  /** يحفظ ملف الصورة ويعيد قيمتها للمنتج */
  addImage(data) {
    const type = imageType(data);
    if (!type) throw new Error('الملف ليس صورة صالحة');
    const name = `${createHash('sha256').update(data).digest('hex').slice(0, 20)}.${type}`;
    if (!this.dir) this.#memoryImages.set(name, data);
    else {
      const folder = join(this.dir, 'images');
      mkdirSync(folder, { recursive: true });
      if (this.#pruneImages(folder) >= MAX_IMAGES) throw new Error('بلغت الحد الأعلى لعدد الصور');
      writeFileSync(join(folder, name), data);
    }
    return UPLOADED + name;
  }

  /** يحذف صورًا لا يستخدمها أي منتج منذ يوم، ويعيد عدد الباقي */
  #pruneImages(folder) {
    const used = new Set([...this.products.values()].map((p) => p.image));
    let count = 0;
    for (const name of readdirSync(folder)) {
      const stat = statSync(join(folder, name), { throwIfNoEntry: false });
      if (IMAGE_NAME.test(name) && !used.has(UPLOADED + name) && stat && Date.now() - stat.mtimeMs > 864e5) unlinkSync(join(folder, name));
      else count++;
    }
    return count;
  }

  image(name) {
    if (!IMAGE_NAME.test(name)) return null;
    if (!this.dir) return this.#memoryImages.get(name) ?? null;
    const path = join(this.dir, 'images', name);
    return existsSync(path) ? readFileSync(path) : null;
  }

  setImage(code, image) {
    const product = this.products.get(codeKey(code));
    if (!product) return null;
    this.saveProduct({ ...product, image }, product.code);
    return this.products.get(codeKey(code));
  }

  /** «استبدل الكل» بملف بلا صور لا يضيّع الصور المرفوعة */
  keepImages(products) {
    return products.map((p) => {
      const old = this.products.get(codeKey(p.code))?.image;
      return !p.image && old?.startsWith(UPLOADED) ? { ...p, image: old } : p;
    });
  }

  removeProduct(code) {
    const all = new Map(this.products);
    if (!all.delete(codeKey(code))) return false;
    this.replaceCatalog([...all.values()]);
    return true;
  }

  search(q, page, { offersOnly = false, size = 50 } = {}) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const found = [...this.products.values()].reverse().filter((p) => {
      if (offersOnly && !p.offerPrice && !p.featured) return false;
      const text = `${p.code} ${p.name} ${p.category ?? ''}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    return { total: found.length, items: found.slice(page * size, (page + 1) * size), size };
  }

  replaceCatalog(products) {
    const updatedAt = this.now().toISOString();
    this.#write('catalog.json', { updatedAt, decimals: this.currencyDecimals, products });
    this.updatedAt = updatedAt;
    this.products = new Map(products.map((p) => [codeKey(p.code), p]));
    for (const key of this.missing.keys()) if (this.lookup(key)) this.missing.delete(key);
    this.#touch();
  }

  /** يعيد المنتج بسعره الحالي، أو null */
  lookup(code) {
    const direct = this.products.get(codeKey(code));
    if (direct) return this.#view(direct, code);

    const scale = parseScaleCode(code, this.scaleBarcodes);
    const product = scale && this.products.get(codeKey(scale.plu));
    if (product?.unit !== 'kg' || !scale.value) return null;
    const view = this.#view(product, code);
    if (scale.format.type === 'weight') {
      const total = (p) => Math.round((p * scale.value) / 1000);
      return { ...view, sold: 'weighed', grams: scale.value, unitPrice: view.price, price: total(view.price), regularPrice: total(view.regularPrice) };
    }
    const price = Math.round(scale.value * 10 ** (this.currencyDecimals - (scale.format.decimals ?? this.currencyDecimals)));
    return { ...view, sold: 'weighed', price, regularPrice: price, offerUntil: undefined };
  }

  #view(p, code) {
    const onOffer = p.offerPrice && p.offerPrice < p.price && (!p.offerUntil || localDate(this.now()) <= p.offerUntil);
    return {
      code,
      name: p.name,
      category: p.category,
      image: p.image,
      featured: p.featured,
      sold: p.unit === 'kg' ? 'per-kg' : 'piece',
      price: onOffer ? p.offerPrice : p.price,
      regularPrice: p.price,
      offerUntil: onOffer ? p.offerUntil : undefined,
    };
  }

  /** بحث من متسوق: يُسجَّل في الإحصاءات */
  scan(code) {
    const found = this.lookup(code);
    if (found) {
      const direct = this.products.has(codeKey(code));
      const key = codeKey(direct ? code : parseScaleCode(code, this.scaleBarcodes).plu);
      this.scans.set(key, (this.scans.get(key) ?? 0) + 1);
      const day = localDate(this.now());
      this.daily.set(day, (this.daily.get(day) ?? 0) + 1);
      if (this.daily.size > 60) this.daily.delete([...this.daily.keys()].sort()[0]);
    } else if (checkDigitOk(code)) {
      // خانة التحقق تستبعد أخطاء الكتابة من قائمة النواقص
      const key = codeKey(code);
      if (this.missing.has(key) || this.missing.size < MAX_MISSING) {
        const m = this.missing.get(key) ?? { code, count: 0 };
        this.missing.set(key, { ...m, count: m.count + 1, lastAt: this.now().toISOString() });
      }
    }
    this.#touch();
    return found;
  }

  /** العروض السارية: الإعلانات أولًا، ثم الأعلى خصمًا */
  offers({ category, except, limit = 60 } = {}) {
    const discount = (p) => 1 - p.price / p.regularPrice;
    const list = [];
    for (const p of this.products.values()) {
      if (!p.offerPrice && !p.featured) continue;
      if ((category && p.category !== category) || (except && codeKey(p.code) === codeKey(except))) continue;
      const view = this.#view(p, p.code);
      if (view.featured || view.price < view.regularPrice) list.push(view);
    }
    return list.sort((a, b) => Boolean(b.featured) - Boolean(a.featured) || discount(b) - discount(a)).slice(0, limit);
  }

  #lastDays(count) {
    return Array.from({ length: count }, (_, i) => {
      const d = this.now();
      d.setDate(d.getDate() - (count - 1 - i));
      const date = localDate(d);
      return { date, count: this.daily.get(date) ?? 0 };
    });
  }

  addReport(code, shelfPrice) {
    const product = this.lookup(code);
    // ملصق يحمل السعر النهائي فقط لا يمكن مقارنته بسعر الرف
    if (!product || (product.sold === 'weighed' && !product.unitPrice)) return null;
    // سعر الرف للمنتج الموزون هو سعر الكيلو
    const report = {
      id: randomUUID(), code, name: product.sold === 'piece' ? product.name : `${product.name} (للكيلو)`, shelfPrice, systemPrice: product.unitPrice ?? product.price, at: this.now().toISOString(),
    };
    this.reports = [report, ...this.reports].slice(0, MAX_REPORTS);
    this.#touch();
    return report;
  }

  resolveReport(id) {
    const before = this.reports.length;
    this.reports = this.reports.filter((r) => r.id !== id);
    this.#touch();
    return this.reports.length < before;
  }

  stats() {
    const byCount = (a, b) => b.count - a.count;
    return {
      updatedAt: this.updatedAt,
      products: this.products.size,
      offers: this.offers({ limit: Infinity }).length,
      week: this.#lastDays(7),
      top: [...this.scans]
        .map(([key, count]) => ({ code: this.products.get(key)?.code ?? key, name: this.products.get(key)?.name ?? 'منتج محذوف', count }))
        .sort(byCount).slice(0, 20),
      totalScans: [...this.scans.values()].reduce((a, b) => a + b, 0),
      missing: [...this.missing.values()].sort(byCount).slice(0, 100),
      reports: this.reports,
    };
  }
}
