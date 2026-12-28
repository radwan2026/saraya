import { checkDigitOk, cleanCode, codeKey, latinDigits, parsePrice } from './codes.js';

const HEADERS = {
  barcode: ['barcode', 'bar code', 'code', 'ean', 'ean13', 'upc', 'gtin', 'item_code', 'item code', 'الباركود', 'باركود', 'رقم الباركود', 'كود الصنف', 'كود المنتج', 'رقم المنتج', 'رمز المنتج', 'الكود', 'كود', 'رقم الصنف'],
  barcodeImage: ['صورة الباركود', 'صورة باركود'],
  name: ['name', 'product', 'product name', 'item', 'item name', 'description', 'descr', 'الاسم', 'اسم', 'اسم الصنف', 'الصنف', 'اسم المنتج', 'المنتج', 'اسم المادة', 'البيان'],
  price: ['price', 'selling price', 'sale price', 'retail price', 'unit price', 'السعر', 'سعر البيع', 'سعر', 'سعر المنتج', 'سعر القطعة', 'سعر التجزئة', 'سعر المستهلك'],
  offerPrice: ['offer_price', 'offer price', 'سعر العرض', 'السعر بعد الخصم'],
  offerUntil: ['offer_until', 'نهاية العرض'],
  unit: ['unit', 'الوحدة'],
  category: ['category', 'القسم', 'التصنيف', 'المجموعة'],
  image: ['image', 'الصورة', 'صورة المنتج'],
  featured: ['featured', 'مميز', 'إعلان'],
};
export const FIELDS = Object.keys(HEADERS);
const REQUIRED = { barcode: 'الباركود', name: 'اسم المنتج', price: 'السعر' };
// أعمدة رقمية ليست سعر البيع، فلا نقترحها سعرًا
const NOT_PRICE = /شراء|تكلفة|جملة|كمية|رصيد|مخزون|عدد|رقم|ضريبة|cost|wholesale|qty|quantity|stock|id|no\b|#|tax|tag|flag|date|_xp|expir|auto|تاريخ|صلاحية|^[مت]\.?$/i;
const CURRENCIES = ['دينار', 'دينار ليبي', 'د.ل', 'د.ل.', 'lyd'];
const YES = ['نعم', 'yes', '1', 'true'];
const KG = ['kg', 'كجم', 'كغ', 'كغم', 'كيلو', 'كيلوغرام', 'كيلوجرام'];

/** يفك ترميز الملف: UTF-8 أو UTF-16 أو Windows-1256 (الشائع في برامج المحاسبة العربية) */
export function decodeText(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1256').decode(buf);
  }
}

/** يحلل CSV ويعيد صفوفًا مع رقم السطر الأصلي */
export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows = [];
  let cells = [], cell = '', quoted = false, line = 1, start = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim())) rows.push({ line: start, cells });
    cells = [];
    cell = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      cell = '';
      quoted = true;
    } else if (c === delim) {
      cells.push(cell);
      cell = '';
    } else if (c === '\n') {
      endRow();
      start = line;
    } else if (c !== '\r') cell += c;
  }
  if (quoted) throw new Error(`علامة اقتباس غير مغلقة في الصف الذي يبدأ بالسطر ${start}`);
  endRow();
  return rows;
}

function parseDate(raw) {
  const s = latinDigits(raw).trim();
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date((Math.floor(Number(s)) - 25569) * 864e5).toISOString().slice(0, 10); // تاريخ Excel
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (!iso) throw new Error(`التاريخ «${raw}» غير صالح، استخدم الصيغة 2026-12-31`);
  const [y, m, d] = iso.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) throw new Error(`التاريخ «${raw}» غير صالح`);
  return date.toISOString().slice(0, 10);
}

/** يحذف اسم العملة قبل الرقم أو بعده: «23 دينار» ← «23» */
function stripCurrency(raw, currency) {
  const m = /^(\D*?)\s*([\d٠-٩](?:[\d٠-٩.,٫٬\s]*[\d٠-٩])?)\s*(\D*)$/.exec(raw.trim());
  const word = m && (m[1] + m[3]).trim().toLowerCase();
  return word && [...CURRENCIES, currency?.toLowerCase()].includes(word) ? m[2] : raw;
}

const normalize = (h) => (h ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

export function isPrice(raw, currency) {
  try {
    return parsePrice(stripCurrency(raw, currency), 3) > 0;
  } catch {
    return false;
  }
}

/**
 * يتعرف على صف العناوين والأعمدة. ما لا يُعرف من عنوانه يُقترح من محتواه ويُذكر في guessed،
 * فلا يُعتمد إلا بعد موافقة المستخدم. header = -1 يعني أن الملف بلا عناوين
 */
export function detectColumns(rows, { currency, header } = {}) {
  const match = (cells) => {
    const names = cells.map(normalize);
    const found = {};
    for (const [field, aliases] of Object.entries(HEADERS)) {
      const i = names.findIndex((n) => aliases.includes(n));
      if (i >= 0) found[field] = i;
    }
    return found;
  };
  if (header === undefined) {
    let best = 1;
    rows.slice(0, 20).forEach((r, i) => {
      const score = Object.keys(match(r.cells)).length;
      if (score > best) [best, header] = [score, i];
    });
    // بلا عناوين معروفة: أول صف فيه نصوص ولا يحتوي على باركود أو سعر
    header ??= rows.slice(0, 20).findIndex((r) =>
      r.cells.filter((c) => c.trim()).length > 1 && !r.pictures?.size && !r.cells.some((c) => isPrice(c, currency)));
  }
  const columns = header >= 0 ? match(rows[header].cells) : {};
  const guessed = [];
  const sample = rows.slice(header + 1, header + 201);
  const width = Math.max(0, ...sample.map((r) => Math.max(r.cells.length, ...[...(r.pictures?.keys() ?? [])].map((c) => c + 1))));
  const stats = Array.from({ length: width }, (_, i) => {
    const values = sample.map((r) => (r.cells[i] ?? '').trim()).filter(Boolean);
    const share = (test) => (values.length ? values.filter(test).length / values.length : 0);
    return {
      i,
      title: header >= 0 ? normalize(rows[header].cells[i]) : '',
      pictures: sample.filter((r) => r.pictures?.has(i)).length,
      codes: share((v) => checkDigitOk(cleanCode(v) ?? '')),
      // عمود الترقيم 1، 2، 3 ليس سعرًا
      // قيمة واحدة مكررة علامة في برنامج المحل، لا سعر
      constant: values.length >= 20 && new Set(values).size === 1,
      serial: values.length > 1 && values.every((v, n) => !n || Number(v) === Number(values[n - 1]) + 1),
      prices: share((v) => isPrice(v, currency)),
      words: share((v) => /\p{L}{2}/u.test(v) && !isPrice(v, currency)) * new Set(values).size,
    };
  });
  // إن وُجد عمود اسمه سعر فلا نقترح غيره: نترك الاختيار للمستخدم بدل سعر خاطئ
  const saysPrice = (c) => /سعر|price/.test(c.title) && !NOT_PRICE.test(c.title);
  const named = stats.some(saysPrice);
  const guess = (field, score) => {
    if (columns[field] !== undefined) return;
    const used = Object.values(columns);
    const [top] = stats.filter((c) => !used.includes(c.i)).map((c) => ({ i: c.i, score: score(c) })).sort((a, b) => b.score - a.score);
    if (top?.score > 0) {
      columns[field] = top.i;
      guessed.push(field);
    }
  };
  if (columns.barcodeImage === undefined) guess('barcode', (c) => (c.codes > 0.5 ? c.codes : c.pictures > sample.length / 2 ? 0.4 : 0));
  guess('price', (c) => (c.prices > 0.7 && c.codes < 0.5 && !c.serial && !c.constant && !NOT_PRICE.test(c.title) && (!named || saysPrice(c)) ? c.prices : 0));
  guess('name', (c) => c.words);
  return { header, columns, guessed, width };
}

/** يبني منتجًا من نصوص حقوله، ويرمي خطأً برسالة للمستخدم */
export function buildProduct(get, { decimals, currency, warn = () => {} }) {
  const raw = get('barcode');
  if (/^\d+([.,]\d+)?E\+?\d+$/i.test(latinDigits(raw))) {
    throw new Error(`حوّل Excel الباركود إلى «${raw}»، اجعل العمود نصًا ثم أعد التصدير`);
  }
  if (!raw) throw new Error('الباركود ناقص');
  const code = cleanCode(raw);
  if (!code) throw new Error(`الباركود «${raw}» غير صالح`);
  const name = get('name');
  if (!name) throw new Error('اسم المنتج ناقص');
  if (!get('price')) throw new Error('السعر ناقص');
  const price = parsePrice(stripCurrency(get('price'), currency), decimals);
  if (!price) throw new Error('السعر صفر');
  const product = { code, name, price, unit: KG.includes(get('unit').toLowerCase()) ? 'kg' : 'piece' };
  if (get('category')) product.category = get('category');
  if (get('image')) product.image = get('image');
  if (YES.includes(latinDigits(get('featured')).toLowerCase())) product.featured = true;
  if (get('offerPrice')) {
    const offer = parsePrice(stripCurrency(get('offerPrice'), currency), decimals);
    if (offer > 0 && offer < price) {
      product.offerPrice = offer;
      if (get('offerUntil')) product.offerUntil = parseDate(get('offerUntil'));
    } else warn(`سعر العرض لـ«${name}» ليس أقل من السعر، فتم تجاهله`);
  }
  if (/^\d{13}$/.test(code) && !checkDigitOk(code)) warn(`خانة التحقق في الباركود ${code} خاطئة، وقد لا يُقرأ`);
  return product;
}

/**
 * يحوّل الصفوف إلى { products, fields, errors, warnings }.
 * columns: توزيع الأعمدة الذي وافق عليه المستخدم. بدونه تُقبل العناوين المعروفة فقط
 * readPicture: يقرأ الباركود من صورة، لملفات Excel التي تضع صورته بدل رقمه
 */
export async function readRows(rows, { decimals, currency, readPicture, header, columns }) {
  if (!rows.length) throw new Error('الملف فارغ');
  if (!columns) {
    const found = detectColumns(rows, { currency });
    ({ header, columns } = found);
    for (const f of found.guessed) delete columns[f];
  }
  const has = (f) => columns[f] !== undefined;
  const missing = Object.keys(REQUIRED).filter((f) => !has(f) && !(f === 'barcode' && has('barcodeImage')));
  if (missing.length) throw new Error(`أعمدة ناقصة في الملف: ${missing.map((f) => REQUIRED[f]).join('، ')}`);

  const products = new Map();
  const errors = [], warnings = [];
  for (const { line, cells, pictures } of rows.slice(header + 1)) {
    try {
      const values = {};
      for (const f of Object.keys(columns)) values[f] = (cells[columns[f]] ?? '').trim();
      if (!values.barcode) {
        const picture = pictures?.get(columns.barcode) ?? pictures?.get(columns.barcodeImage);
        if (picture) values.barcode = await readPicture(picture);
        if (picture && !values.barcode) throw new Error('تعذّرت قراءة الباركود من الصورة، اكتب رقمه');
      }
      const product = buildProduct((f) => values[f] ?? '', { decimals, currency, warn: (message) => warnings.push({ line, message }) });
      const key = codeKey(product.code);
      if (products.has(key)) warnings.push({ line, message: `الباركود ${product.code} مكرر، واعتُمد السطر الأخير` });
      products.set(key, product);
    } catch (e) {
      errors.push({ line, message: e.message });
    }
  }
  return { products: [...products.values()], fields: Object.keys(columns), errors, warnings };
}
