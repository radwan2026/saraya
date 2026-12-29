// تصدير MP4 داخل المتصفح (WebCodecs): الملف لا يغادر جهاز المستخدم.
import { Muxer, ArrayBufferTarget } from './vendor/mp4-muxer.mjs';
import { at } from './core.js';
import { draw } from './render.js';

const FPS = 25, RATE = 48000;
// انتظار لا يبطئه المتصفح حين تكون الصفحة في الخلفية، بخلاف setTimeout.
const breathe = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
const drained = (enc) => new Promise((ok) => { enc.addEventListener('dequeue', ok, { once: true }); });

/** يقرأ إطارات المصدر بالتتابع، وهو أسرع كثيراً من القفز داخل عنصر الفيديو. يعيد null إن لم يدعم المتصفح الصيغة. */
async function frameReader(file, times) {
  try {
    const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } = await import('./vendor/mediabunny.min.mjs');
    const track = await new Input({ source: new BlobSource(file), formats: ALL_FORMATS }).getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const first = await track.getFirstTimestamp(), it = new VideoSampleSink(track).samplesAtTimestamps(times.map((t) => Math.max(t, first)));
    let last = null;
    return {
      async next() {
        const { value } = await it.next();
        if (value) { last?.close(); last = value; }
        return last && { sample: last, videoWidth: last.displayWidth, videoHeight: last.displayHeight };
      },
      async close() { last?.close(); await it.return?.(); },
    };
  } catch { return null; }
}

export function seek(el, time) {
  return new Promise((ok) => {
    const target = Math.min(time, Math.max(0, (el.duration || 0) - 0.05));
    if (Math.abs(el.currentTime - target) < 0.005 && el.readyState >= 2) return ok();
    const done = () => { clearTimeout(timer); el.removeEventListener('seeked', done); ok(); };
    const timer = setTimeout(done, 3000);
    el.addEventListener('seeked', done);
    el.currentTime = target;
  });
}

async function pickVideo(width, height) {
  if (!('VideoEncoder' in self)) throw new Error('هذا المتصفح لا يدعم التصدير. استخدم إصداراً حديثاً من Chrome أو Edge أو Safari.');
  for (const [codec, mux] of [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc'], ['vp09.00.40.08', 'vp9']]) {
    const config = { codec, width, height, bitrate: 4_000_000, framerate: FPS };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => ({}))).supported) return { config, mux };
  }
  throw new Error('لم نجد مرمّز فيديو مناسباً في هذا المتصفح.');
}
async function pickAudio() {
  if (!('AudioEncoder' in self)) return null;
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const config = { codec, sampleRate: RATE, numberOfChannels: 2, bitrate: 128_000 };
    if ((await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) return { config, mux };
  }
  return null;
}

export async function exportVideo({ tl, W, H, opts, audio, file, onProgress }) {
  const v = await pickVideo(W, H), a = audio && (await pickAudio());
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target, fastStart: 'in-memory',
    video: { codec: v.mux, width: W, height: H, frameRate: FPS },
    ...(a && { audio: { codec: a.mux, numberOfChannels: 2, sampleRate: RATE } }),
  });
  let failure = null;
  const error = (e) => { failure = e; };
  const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error });
  enc.configure(v.config);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const total = Math.max(1, Math.ceil(tl.duration * FPS));
  const pip = opts.mode === 'pip' && opts.video;
  let reader = pip && file ? await frameReader(file, Array.from({ length: total }, (_, i) => at(tl, i / FPS).src)) : null;
  for (let i = 0; i < total; i++) {
    const t = i / FPS, { sign, src } = at(tl, t);
    let video = opts.video;
    if (reader) { try { video = (await reader.next()) || video; } catch { reader = null; } }
    if (pip && !reader) { video = opts.video; await seek(video, src); }
    if (sign?.letter < 0) {
      const el = opts.assets.clips.get(sign.word.clip)?.el;
      if (el?.tagName === 'VIDEO') await seek(el, Math.max(0, t - sign.t0));
    }
    draw(ctx, W, H, tl, t, { ...opts, video });
    const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1e6), duration: 1e6 / FPS });
    enc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    while (enc.encodeQueueSize > 8 && !failure) await drained(enc);
    if (failure) throw failure;
    if (i % 5 === 0) { onProgress(i / total); await breathe(); }
  }
  await enc.flush();
  await reader?.close();

  if (a) {
    const ae = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error });
    ae.configure(a.config);
    const N = Math.ceil(tl.duration * RATE), L = new Float32Array(N), R = new Float32Array(N);
    const l = audio.getChannelData(0), r = audio.numberOfChannels > 1 ? audio.getChannelData(1) : l;
    for (const p of tl.pieces) {
      const from = Math.round(p.src0 * RATE), to = Math.round(p.src1 * RATE), dst = Math.round(p.t0 * RATE);
      L.set(l.subarray(from, to).subarray(0, N - dst), dst); R.set(r.subarray(from, to).subarray(0, N - dst), dst);
    }
    const size = 4800;
    for (let i = 0; i < N; i += size) {
      const n = Math.min(size, N - i), data = new Float32Array(n * 2);
      data.set(L.subarray(i, i + n)); data.set(R.subarray(i, i + n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / RATE) * 1e6), data });
      ae.encode(ad); ad.close();
      while (ae.encodeQueueSize > 50 && !failure) await drained(ae);
      if (failure) throw failure;
    }
    await ae.flush();
  }
  if (failure) throw failure;
  muxer.finalize();
  return { blob: new Blob([target.buffer], { type: 'video/mp4' }), silent: !!audio && !a };
}
