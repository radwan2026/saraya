// عامل التفريغ: يشغّل Whisper داخل المتصفح. إن وُجد مجلد model/ استُخدم، وإلا نُزّل النموذج من Hugging Face.
let asr = null;
const status = (s) => postMessage({ status: s });

const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';

// ملفات النموذج المرفقة بالصفحة مجزّأة (حد 32 م.ب للملف)، فنجمعها هنا مع عرض التقدم.
async function bytes(names, onRead) {
  const parts = [];
  for (const n of names) {
    const r = await fetch(new URL(`model/${n}`, self.location.href));
    if (!r.ok) throw new Error(`ملف ناقص ${n}`);
    for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); onRead(value.length); }
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

async function init() {
  const manifest = await fetch(new URL('model/files.json', self.location.href)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const { pipeline, env } = await import(manifest ? new URL('model/transformers.min.js', self.location.href).href : LIB);
  const wasm = env.backends.onnx.wasm;
  wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  let name = 'onnx-community/whisper-base';
  const got = {};
  if (manifest) {
    let n = 0;
    const read = (k) => { n += k; status(`ننزّل نموذج التفريغ: ${(n / 1e6).toFixed(0)} من ${(manifest.bytes / 1e6).toFixed(0)} م.ب`); };
    wasm.wasmPaths = { mjs: new URL(`model/${manifest.ortModule}`, self.location.href).href };
    wasm.wasmBinary = (await bytes(manifest.ortWasm, read)).buffer;
    const files = {};
    for (const [k, v] of Object.entries(manifest.weights)) files[k] = await bytes(v, read);
    const net = self.fetch.bind(self);
    self.fetch = (u, o) => { const f = files[String(u?.url || u).split('/').pop()]; return f ? Promise.resolve(new Response(f, { headers: { 'content-length': String(f.length) } })) : net(u, o); };
    env.localModelPath = new URL('./', self.location.href).href; env.allowRemoteModels = false; env.allowLocalModels = true; env.useBrowserCache = false;
    name = 'model';
  } else env.allowLocalModels = false;
  return pipeline('automatic-speech-recognition', name, {
    dtype: 'q8', device: 'wasm',
    progress_callback: (p) => {
      if (manifest || p.status !== 'progress') return;
      got[p.file] = p.loaded;
      status(`ننزّل نموذج التفريغ: ${(Object.values(got).reduce((x, y) => x + y, 0) / 1e6).toFixed(0)} م.ب`);
    },
  });
}

onmessage = async ({ data: pcm }) => {
  try {
    asr ??= await init();
    const total = pcm.length / 16000, lines = [], step = 28;
    // نافذة بعد نافذة: تقدّم مرئي، وتبدأ كل نافذة من نهاية آخر جملة مكتملة.
    for (let at = 0; at < total - 0.2;) {
      status(`نفرّغ الكلام: ${Math.round((at / total) * 100)}٪`);
      const part = pcm.subarray(Math.round(at * 16000), Math.round(Math.min(total, at + step) * 16000));
      let peak = 0;
      for (let i = 0; i < part.length; i += 7) peak = Math.max(peak, Math.abs(part[i]));
      let next = at + step;
      if (peak > 0.01) {
        const { chunks = [] } = await asr(part, { language: 'arabic', task: 'transcribe', return_timestamps: true, no_repeat_ngram_size: 4 });
        const last = chunks.at(-1);
        if (next < total && chunks.length > 1 && last.timestamp[0] > 5) { next = at + last.timestamp[0]; chunks.pop(); }
        for (const c of chunks) {
          const text = c.text.trim();
          if (/\p{L}/u.test(text)) lines.push({ start: at + (c.timestamp[0] || 0), text });
        }
      }
      at = next;
    }
    postMessage({ lines });
  } catch (e) { postMessage({ error: String(e?.message || e).slice(0, 160) }); }
};
