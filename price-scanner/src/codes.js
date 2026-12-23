// أدوات الباركود والأرقام
export function latinDigits(s) {
  return String(s ?? '')
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
}

/** يعيد الباركود بصيغة موحدة، أو null إن لم يكن صالحًا */
export function cleanCode(raw) {
  const s = latinDigits(raw).replace(/[\s\u200e\u200f\ufeff]/g, '').toUpperCase();
  return /^[0-9A-Z._-]{1,32}$/.test(s) ? s : null;
}

/** مفتاح البحث: يتجاهل الأصفار البادئة، لأن UPC-A = EAN-13 بصفر، ولأن Excel يحذفها */
export function codeKey(code) {
  return /^\d+$/.test(code) ? code.replace(/^0+(?=\d)/, '') : code;
}

export function checkDigitOk(code) {
  if (!/^(\d{8}|\d{12,13})$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < code.length - 1; i++) {
    sum += Number(code[i]) * ((code.length - 1 - i) % 2 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === Number(code.at(-1));
}

/** يفك باركود الميزان إلى رقم صنف وقيمة، أو null */
export function parseScaleCode(code, formats) {
  if (code.length !== 13 || !checkDigitOk(code)) return null;
  const format = formats.find((f) => code.startsWith(f.prefix));
  if (!format) return null;
  return { format, plu: code.slice(2, 7), value: Number(code.slice(7, 12)) };
}

/**
 * يحوّل نص السعر إلى أصغر وحدة نقدية (عدد صحيح).
 * يرمي خطأً عند أي غموض: سعر خاطئ أسوأ من سعر مفقود.
 */
export function parsePrice(raw, decimals) {
  let s = latinDigits(raw).replace(/[\s\u200e\u200f]/g, '').replace('٫', '.').replace(/٬/g, '');
  if (/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) throw new Error(`السعر «${raw}» ملتبس، استخدم النقطة للكسور واحذف الفواصل`);
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`السعر «${raw}» غير صالح`);
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (frac.length > decimals) throw new Error(`السعر «${raw}» فيه خانات عشرية أكثر من ${decimals}`);
  return Number(m[1]) * 10 ** decimals + Number(frac.padEnd(decimals, '0') || 0);
}
