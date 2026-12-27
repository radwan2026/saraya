"""فحص جودة التسجيل واستخراج خصائصه. مسار تجريبي: يصف الصوت ولا يحدد العطل منه."""

import io
import wave

import numpy as np


class BadAudio(ValueError):
    pass


def analyse_wav(data: bytes) -> dict:
    try:
        with wave.open(io.BytesIO(data)) as w:
            if w.getsampwidth() != 2 or w.getnchannels() != 1 or not 8000 <= w.getframerate() <= 48000:
                raise BadAudio("صيغة التسجيل غير مدعومة")
            rate, frames = w.getframerate(), w.getnframes()
            if frames > rate * 31:
                raise BadAudio("التسجيل أطول من 30 ثانية")
            x = np.frombuffer(w.readframes(frames), dtype="<i2").astype(np.float64) / 32768
    except (wave.Error, EOFError, ValueError) as err:
        raise err if isinstance(err, BadAudio) else BadAudio("ملف الصوت غير صالح") from err

    seconds = len(x) / rate
    if seconds < 2:
        return {"quality": "short", "message": "التسجيل قصير. سجّل من 5 إلى 15 ثانية.", "seconds": round(seconds, 1)}

    rms = float(np.sqrt(np.mean(x**2)))
    clipped = float(np.mean(np.abs(x) > 0.985))
    n = 2048
    segs = x[: len(x) // n * n].reshape(-1, n) * np.hanning(n)
    power = (np.abs(np.fft.rfft(segs, axis=1)) ** 2).mean(0) + 1e-12
    freqs = np.fft.rfftfreq(n, 1 / rate)
    keep = freqs > 60
    p, f = power[keep], freqs[keep]
    share = {name: float(p[(f >= a) & (f < b)].sum() / p.sum()) for name, a, b in (("low", 60, 400), ("mid", 400, 2000), ("high", 2000, 9e4))}
    flatness = float(np.exp(np.log(p).mean()) / p.mean())  # قريب من 1 = ضوضاء بيضاء

    if rms < 0.004:
        quality, message = "quiet", "الصوت منخفض جداً. قرّب الهاتف من مصدر الصوت وأعد التسجيل."
    elif clipped > 0.02:
        quality, message = "clipped", "الصوت مشوّه من قوته. أبعد الهاتف قليلاً وأعد التسجيل."
    elif flatness > 0.5:
        quality, message = "noisy", "الضوضاء تغطي على الصوت. سجّل في مكان أهدأ وبعيداً عن الريح."
    else:
        quality, message = "ok", "جودة التسجيل مقبولة."
    band = max(share, key=share.get)
    return {
        "quality": quality, "message": message, "seconds": round(seconds, 1), "band": band,
        "band_label": {"low": "ترددات منخفضة (طرق أو هدير)", "mid": "ترددات متوسطة", "high": "ترددات حادة (صفير)"}[band],
        "peak_hz": round(float(f[p.argmax()])),
    }
