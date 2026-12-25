# Extend a track to a target length by repeating an inner passage, joined on matching beats.
import numpy as np, soundfile as sf, librosa, sys
x, sr = sf.read("dark.wav"); mono = x.mean(1)
TARGET = 180.0
need = TARGET - len(x) / sr
tempo, beats = librosa.beat.beat_track(y=mono, sr=sr, units="frames", hop_length=512)
bt = librosa.frames_to_time(beats, sr=sr, hop_length=512)
C = librosa.feature.chroma_cqt(y=mono, sr=sr, hop_length=512)
Mf = librosa.feature.mfcc(y=mono, sr=sr, hop_length=512, n_mfcc=20)
F = np.vstack([librosa.util.normalize(C, axis=0), librosa.util.normalize(Mf, axis=0) * .7])
Fs = librosa.util.sync(F, beats, aggregate=np.mean)
Fs = Fs / (np.linalg.norm(Fs, axis=0, keepdims=True) + 1e-9)
best = None
W = 8
for i in range(W, len(bt) - W):
    for j in range(i + 1, len(bt) - W):
        lag = bt[j] - bt[i]
        if not (need - .3 <= lag <= need + 2.0): continue
        if bt[i] < 12 or bt[j] > len(x) / sr - 15: continue
        sim = np.mean(np.sum(Fs[:, i - W:i + W] * Fs[:, j - W:j + W], axis=0))
        if best is None or sim > best[0]: best = (sim, i, j)
sim, i, j = best
a, b = bt[i], bt[j]        # play to b, jump back to a
print(f"tempo {float(np.atleast_1d(tempo)[0]):.1f}  jump at {b:.2f}s back to {a:.2f}s  lag {b-a:.2f}s  similarity {sim:.3f}")
xf = int(.35 * sr); ib, ia = int(b * sr), int(a * sr)
r = np.linspace(0, 1, xf)[:, None]
out = np.concatenate([x[:ib - xf], x[ib - xf:ib] * np.sqrt(1 - r) + x[ia - xf:ia] * np.sqrt(r), x[ia:]])
out = out[:int(TARGET * sr)]
if len(out) < TARGET * sr: out = np.concatenate([out, np.zeros((int(TARGET * sr) - len(out), 2))])
sf.write("dark180.wav", out.astype(np.float32), sr)
print("length", round(len(out) / sr, 2), "natural ending at", round((len(x) + ib - ia) / sr, 2))
