// ملف ZIP بلا ضغط (المقاطع مضغوطة أصلاً)، يفتح على أي جهاز. القراءة تقبل أيضاً ملفات ZIP العادية.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function crc32(b) { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }

export async function makeZip(files) {
  const parts = [], dir = [];
  let at = 0;
  for (const { name, blob } of files) {
    const n = new TextEncoder().encode(name), crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const head = (central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30)), o = central ? 2 : 0;
      v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true);
      if (central) { v.setUint16(4, 20, true); v.setUint32(42, at, true); }
      v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint16(12 + o, 0x21, true);
      v.setUint32(14 + o, crc, true); v.setUint32(18 + o, blob.size, true); v.setUint32(22 + o, blob.size, true); v.setUint16(26 + o, n.length, true);
      return v.buffer;
    };
    dir.push(head(true), n); parts.push(head(false), n, blob);
    at += 30 + n.length + blob.size;
  }
  const size = dir.reduce((a, d) => a + d.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end.buffer], { type: 'application/zip' });
}

export async function readZip(file) {
  const view = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const base = Math.max(0, file.size - 65557), tail = await view(base, file.size);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('الملف ليس ZIP سليماً');
  const count = tail.getUint16(e + 10, true), start = tail.getUint32(e + 16, true);
  const d = await view(start, start + tail.getUint32(e + 12, true)), out = [];
  for (let i = 0, p = 0; i < count; i++) {
    if (d.getUint32(p, true) !== 0x02014b50) throw new Error('الملف ليس ZIP سليماً');
    const method = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), at = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, nl));
    p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    if (name.endsWith('/') || name.startsWith('__MACOSX') || (method && method !== 8)) continue;
    const h = await view(at, at + 30), from = at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let blob = file.slice(from, from + size);
    if (method === 8) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    out.push({ name, blob });
  }
  return out;
}
