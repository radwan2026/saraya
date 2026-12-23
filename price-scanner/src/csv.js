import { checkDigitOk, cleanCode, codeKey, latinDigits, parsePrice } from './codes.js';

const HEADERS = {
  barcode: ['barcode', 'code', 'ean', 'الباركود', 'باركود', 'رقم الباركود', 'رقم الصنف'],
  barcodeImage: ['صورة الباركود', 'صورة باركود'],
  name: ['name', 'product', 'description', 'الاسم', 'اسم الصنف', 'الصنف', 'اسم المنتج', 'المنتج'],
  price: ['price', 'السعر', 'سعر البيع', 'سعر'],
  offerPrice: ['offer_price', 'سعر العرض'],
  offerUntil: ['offer_until', 'نهاية العرض'],
  unit: ['unit', 'الوحدة'],
  category: ['category', 'القسم', 'التصنيف'],
  image: ['image', 'الصورة'],
  featured: ['featured', 'مميز', 'إعلان'],
};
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

/** يحذف اسم العملة بعد الرقم: «23 دينار» ← «23» */
function stripCurrency(raw, currency) {
  const m = /^([\d٠-٩.,٫٬\s]*[\d٠-٩])\s*(\D+)$/.exec(raw.trim());
  return m && [...CURRENCIES, currency?.toLowerCase()].includes(m[2].trim().toLowerCase()) ? m[1] : raw;
}

/**
 * يحوّل الصفوف إلى { products, errors, warnings }.
 * readPicture: يقرأ الباركود من صورة، لملفات Excel التي تضع صورته بدل رقمه
 */
export async function readRows([header, ...rows], { decimals, currency, readPicture }) {
  if (!header) throw new Error('الملف فارغ');
  const names = header.cells.map((c) => c.trim().replace(/\s+/g, ' ').toLowerCase());
  const col = {};
  for (const [field, aliases] of Object.entries(HEADERS)) col[field] = names.findIndex((n) => aliases.includes(n));
  const missing = ['barcode', 'name', 'price'].filter((f) => col[f] < 0 && !(f === 'barcode' && col.barcodeImage >= 0)).map((f) => HEADERS[f].find((h) => /[ء-ي]/.test(h)));
  if (missing.length) throw new Error(`أعمدة ناقصة في الملف: ${missing.join('، ')}`);

  const products = new Map();
  const errors = [], warnings = [];
  for (const { line, cells, pictures } of rows) {
    const get = (f) => (col[f] < 0 ? '' : (cells[col[f]] ?? '').trim());
    try {
      let raw = get('barcode');
      if (!raw) {
        const picture = pictures?.get(col.barcode) ?? pictures?.get(col.barcodeImage);
        if (picture) raw = await readPicture(picture);
        if (!raw) throw new Error(picture ? 'تعذّرت قراءة الباركود من الصورة، اكتب رقمه' : 'الباركود ناقص');
      }
      if (/^\d+([.,]\d+)?E\+?\d+$/i.test(latinDigits(raw))) {
        throw new Error(`حوّل Excel الباركود إلى «${raw}»، اجعل العمود نصًا ثم أعد التصدير`);
      }
      const code = cleanCode(raw);
      if (!code) throw new Error(`الباركود «${raw}» غير صالح`);
      const name = get('name');
      if (!name) throw new Error('اسم المنتج ناقص');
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
        } else warnings.push({ line, message: `سعر العرض لـ«${name}» ليس أقل من السعر، فتم تجاهله` });
      }
      if (/^\d{13}$/.test(code) && !checkDigitOk(code)) {
        warnings.push({ line, message: `خانة التحقق في الباركود ${code} خاطئة، وقد لا يُقرأ` });
      }
      const key = codeKey(code);
      if (products.has(key)) warnings.push({ line, message: `الباركود ${code} مكرر، واعتُمد السطر الأخير` });
      products.set(key, product);
    } catch (e) {
      errors.push({ line, message: e.message });
    }
  }
  return { products: [...products.values()], errors, warnings };
}
