import { posix } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const MAX_UNZIPPED = 300 * 1024 * 1024;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
  name ? ENTITIES[name] ?? all : String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)));
const attr = (attrs, name) => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs);
  return m ? decode(m[1]) : undefined;
};
/** كل العناصر بهذا الاسم: [{ attrs, body }] */
const tags = (xml, name) =>
  [...(xml ?? '').matchAll(new RegExp(`<${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</${name}>)`, 'g'))]
    .map((m) => ({ attrs: m[1] ?? '', body: m[2] ?? '' }));
const textOf = (xml) => tags(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ''), 't').map((t) => decode(t.body)).join('');

const columnIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** يقرأ ورقة ويعيد { sheets: الأسماء, rows }. pictures: رقم العمود ← بيانات الصورة الموضوعة في الخلية أو فوقها */
export function readXlsx(buf, sheetIndex = 0) {
  let total = 0;
  let files;
  try {
    files = unzipSync(buf, {
      filter: (f) => {
        if (!/\.(xml|rels|png|jpe?g|gif|bmp)$/i.test(f.name)) return false;
        total += f.originalSize;
        if (total > MAX_UNZIPPED) throw new Error('too big');
        return true;
      },
    });
  } catch {
    throw new Error('ملف Excel تالف أو كبير جدًا');
  }
  // بعض البرامج تكتب <x:row> بدل <row>، فنحذف البادئة
  const xml = (path) => files[path] && strFromU8(files[path]).replace(/<(\/?)[\w-]+:/g, '<$1');
  const rels = (path) => new Map(tags(xml(posix.join(posix.dirname(path), '_rels', `${posix.basename(path)}.rels`)), 'Relationship')
    .map(({ attrs }) => {
      const target = attr(attrs, 'Target') ?? '';
      return [attr(attrs, 'Id'), {
        type: attr(attrs, 'Type') ?? '',
        path: target.startsWith('/') ? target.slice(1) : posix.join(posix.dirname(path), target),
      }];
    }));

  const workbook = 'xl/workbook.xml';
  const sheets = tags(xml(workbook), 'sheet').filter((s) => !/hidden/i.test(attr(s.attrs, 'state') ?? ''));
  const chosen = sheets[sheetIndex];
  const sheetPath = chosen && rels(workbook).get(attr(chosen.attrs, 'r:id'))?.path;
  const sheet = sheetPath && xml(sheetPath);
  if (!sheet) throw new Error('ليس ملف Excel صالحًا');

  const strings = tags(xml('xl/sharedStrings.xml'), 'si').map((s) => textOf(s.body));
  const cellPicture = inCellPictures(xml, rels, files);
  const rows = new Map();
  let line = 0;
  for (const row of tags(sheet, 'row')) {
    line = Number(attr(row.attrs, 'r') ?? line + 1);
    const cells = [], pictures = new Map();
    let col = -1;
    for (const c of tags(row.body, 'c')) {
      const ref = attr(c.attrs, 'r');
      col = ref ? columnIndex(ref) : col + 1;
      if (col > 200) break;
      const type = attr(c.attrs, 't') ?? 'n';
      const value = tags(c.body, 'v')[0]?.body ?? '';
      if (type === 's') cells[col] = strings[Number(value)] ?? '';
      else if (type === 'inlineStr') cells[col] = textOf(c.body);
      else if (type === 'str') cells[col] = decode(value);
      // دقة Excel خمسة عشر رقمًا، والباقي ضجيج مثل 5.7499999999999996
      else if (type === 'n' && value) cells[col] = String(Number(Number(value).toPrecision(15)));
      const picture = attr(c.attrs, 'vm') && cellPicture(Number(attr(c.attrs, 'vm')));
      if (picture) pictures.set(col, picture);
    }
    rows.set(line, { line, cells: Array.from(cells, (v) => v ?? ''), pictures });
  }

  // الصور العائمة: تُنسب إلى الخلية التي يقع فيها مركزها تقريبًا، أو ركنها إن لم يُعرف آخرها
  for (const { type, path } of rels(sheetPath).values()) {
    if (!type.endsWith('/drawing')) continue;
    const drawingRels = rels(path);
    for (const name of ['twoCellAnchor', 'oneCellAnchor']) {
      for (const { body } of tags(xml(path), name)) {
        const embed = /<blip\s[^>]*r:embed="([^"]+)"/.exec(body)?.[1];
        const picture = files[drawingRels.get(embed)?.path];
        const at = (corner, axis) => {
          const v = tags(tags(body, corner)[0]?.body, axis)[0]?.body;
          return v === undefined ? null : Number(v);
        };
        const middle = (axis) => Math.floor((at('from', axis) + (at('to', axis) ?? at('from', axis))) / 2);
        const row = rows.get(middle('row') + 1);
        if (picture && row && !row.pictures.has(middle('col'))) row.pictures.set(middle('col'), picture);
      }
    }
  }
  return {
    sheets: sheets.map((s) => attr(s.attrs, 'name') ?? ''),
    rows: [...rows.values()].filter((r) => r.pictures.size || r.cells.some((c) => c.trim())),
  };
}

/** صور «وضع في خلية» في Excel الحديث، ومسارها: vm ← metadata ← richValue ← علاقة ← ملف */
function inCellPictures(xml, rels, files) {
  const metadata = xml('xl/metadata.xml');
  if (!metadata) return () => null;
  const valueBlocks = tags(tags(metadata, 'valueMetadata')[0]?.body, 'bk');
  const richBlocks = tags(tags(metadata, 'futureMetadata').find((f) => attr(f.attrs, 'name') === 'XLRICHVALUE')?.body, 'bk');
  const values = tags(xml('xl/richData/rdrichvalue.xml'), 'rv');
  const structures = tags(xml('xl/richData/rdrichvaluestructure.xml'), 's').map((s) => tags(s.body, 'k').map((k) => attr(k.attrs, 'n')));
  const relPath = 'xl/richData/richValueRel.xml';
  const order = tags(xml(relPath), 'rel').map((r) => attr(r.attrs, 'r:id'));
  const targets = rels(relPath);
  return (vm) => {
    const block = Number(attr(tags(valueBlocks[vm - 1]?.body, 'rc')[0]?.attrs ?? '', 'v'));
    const value = values[Number(attr(tags(richBlocks[block]?.body, 'rvb')[0]?.attrs ?? '', 'i'))];
    if (!value) return null;
    const position = structures[Number(attr(value.attrs, 's'))]?.indexOf('_rvRel:LocalImageIdentifier') ?? -1;
    const rel = tags(value.body, 'v')[position]?.body;
    return files[targets.get(order[Number(rel)])?.path] ?? null;
  };
}
