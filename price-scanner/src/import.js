import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { decodeText, detectColumns, isPrice, parseCsv, readRows } from './csv.js';
import { readXlsx } from './xlsx.js';

const wasm = await readFile(fileURLToPath(new URL('../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url)));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) } });

async function readPicture(bytes) {
  try {
    const hits = await readBarcodes(bytes, { formats: ['EAN13', 'EAN8', 'UPCA', 'Code128'], tryHarder: true });
    // صورة فيها أكثر من باركود ملتبسة، فلا نخمّن
    return new Set(hits.map((h) => h.text)).size === 1 ? hits[0].text : null;
  } catch {
    return null;
  }
}

/** يفتح الملف ويتعرف على نوعه من محتواه لا من اسمه */
function openFile(buf, sheet = 0) {
  if (buf.subarray(0, 4).toString('hex') === 'd0cf11e0') {
    throw new Error('هذا ملف Excel قديم (.xls) أو محمي بكلمة مرور. احفظه من Excel بصيغة ‎.xlsx ثم ارفعه');
  }
  if (buf.subarray(0, 2).toString() === 'PK') return readXlsx(buf, sheet);
  return { sheets: [], rows: parseCsv(decodeText(buf)) };
}

export async function readPriceFile(buf, { sheet, ...options }) {
  return readRows(openFile(buf, sheet).rows, { ...options, readPicture });
}

/** معاينة قبل الاستيراد: الأعمدة المقترحة وأول الصفوف */
export function previewFile(buf, { sheet, header, currency }) {
  const { sheets, rows } = openFile(buf, sheet);
  if (!rows.length) return { sheets, rows: 0, sample: [], titles: [], head: [], header: -1, columns: {}, guessed: [] };
  if (header !== undefined && header >= rows.length) header = undefined;
  const { width, ...found } = detectColumns(rows, { currency, header });
  const data = rows.slice(found.header + 1);
  const show = (r) => Array.from({ length: width }, (_, i) => (r.pictures?.has(i) && !r.cells[i] ? '[صورة]' : (r.cells[i] ?? '').slice(0, 80)));
  return {
    ...found,
    sheets,
    rows: data.length,
    // عدد الصفوف التي في كل عمود منها سعر، ليظهر للمستخدم قبل الحفظ
    priced: Array.from({ length: width }, (_, i) => data.filter((r) => isPrice(r.cells[i] ?? '', currency)).length),
    titles: found.header >= 0 ? show(rows[found.header]) : Array(width).fill(''),
    // أول الصفوف كما هي، ليختار المستخدم منها صف العناوين
    head: rows.slice(0, 10).map((r, index) => ({ index, line: r.line, text: r.cells.filter((c) => c.trim()).slice(0, 4).join(' | ').slice(0, 80) })),
    sample: rows.slice(found.header + 1, found.header + 7).map(show),
  };
}
