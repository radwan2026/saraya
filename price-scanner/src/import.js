import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { decodeText, parseCsv, readRows } from './csv.js';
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

/** يقرأ ملف الأسعار، ويتعرف على نوعه من محتواه لا من اسمه */
export async function readPriceFile(buf, options) {
  if (buf.subarray(0, 4).toString('hex') === 'd0cf11e0') {
    throw new Error('هذا ملف Excel قديم (.xls) أو محمي بكلمة مرور. احفظه من Excel بصيغة ‎.xlsx ثم ارفعه');
  }
  const rows = buf.subarray(0, 2).toString() === 'PK' ? readXlsx(buf) : parseCsv(decodeText(buf));
  return readRows(rows, { ...options, readPicture });
}
