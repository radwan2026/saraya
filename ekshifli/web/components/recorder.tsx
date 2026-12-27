"use client";
import { useEffect, useRef, useState } from "react";
import { toWav } from "@/lib/media";
import { Icon } from "./icons";

const MAX = 20;

/** يسجل صوت السيارة ويرسم موجته أثناء التسجيل. */
export function Recorder({ onDone, onError }: { onDone: (wav: Blob) => void; onError: (m: string) => void }) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  async function convert(blob: Blob) {
    setBusy(true);
    try {
      onDone(await toWav(blob));
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return onError("المتصفح لا يدعم التسجيل. ارفع ملف صوت أو اكتب وصفاً");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch {
      return onError("لم يُسمح باستخدام الميكروفون. فعّله من إعدادات المتصفح أو ارفع ملف صوت");
    }
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(an);
    const wave = new Uint8Array(an.fftSize);
    const began = Date.now();
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const c = canvas.current;
      if (!c) return;
      an.getByteTimeDomainData(wave);
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      g.strokeStyle = "#ff6b00";
      g.lineWidth = 3;
      g.beginPath();
      wave.forEach((v, i) => g.lineTo((i / wave.length) * c.width, (v / 255) * c.height));
      g.stroke();
    };
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (s >= MAX) stop.current?.();
    }, 250);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      cancelAnimationFrame(frame);
      clearInterval(timer);
      setSeconds(null);
      convert(new Blob(chunks, { type: rec.mimeType }));
    };
    stop.current = () => {
      if (rec.state !== "inactive") rec.stop();
      stop.current = null;
    };
    rec.start();
    setSeconds(0);
    draw();
  }

  if (busy) return <p className="loading">جارٍ تجهيز التسجيل</p>;
  if (seconds !== null) {
    return (
      <div className="recording">
        <canvas ref={canvas} width={600} height={90} aria-hidden="true" />
        <button type="button" className="btn" onClick={() => stop.current?.()}>أوقف التسجيل ({seconds} ث)</button>
      </div>
    );
  }
  return (
    <div className="row">
      <button type="button" className="btn small" onClick={start}><Icon name="mic" /> سجّل الصوت</button>
      <label className="btn small ghost">ارفع ملف صوت
        <input type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) convert(f); e.target.value = ""; }} />
      </label>
    </div>
  );
}
