/** يصغّر الصورة قبل رفعها ليناسب الاتصال المحدود. */
export async function shrinkImage(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
    return blob ?? file;
  } catch {
    return file; // الخادم يتحقق من الصورة ويعيد رسالة واضحة
  }
}

/** يحوّل أي تسجيل يفهمه المتصفح إلى WAV أحادي 16 كيلوهرتز، بحد 30 ثانية. */
export async function toWav(blob: Blob): Promise<Blob> {
  const RATE = 16000;
  const ctx = new AudioContext();
  let src: AudioBuffer;
  try {
    src = await ctx.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new Error("تعذرت قراءة ملف الصوت. جرّب تسجيلاً مباشراً من الهاتف");
  } finally {
    ctx.close();
  }
  const seconds = Math.min(src.duration, 30);
  const off = new OfflineAudioContext(1, Math.max(1, Math.floor(seconds * RATE)), RATE);
  const node = off.createBufferSource();
  node.buffer = src;
  node.connect(off.destination);
  node.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  buf.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVEfmt ");
  buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true);
  buf.setUint16(22, 1, true);
  buf.setUint32(24, RATE, true);
  buf.setUint32(28, RATE * 2, true);
  buf.setUint16(32, 2, true);
  buf.setUint16(34, 16, true);
  str(36, "data");
  buf.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) => buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  return new Blob([buf.buffer], { type: "audio/wav" });
}
