# Synthesizes an original energetic soundtrack timed to the ad's scenes.
# Usage: python3 music.py out.wav   (numpy only; 44.1 kHz stereo)
import sys, wave
import numpy as np

SR = 44100
DUR = 24.2
N = int(SR * DUR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)

def put(sig, t, pan=0.0, gain=1.0):
    i = int(t * SR)
    if i >= N: return
    sig = sig[: N - i] * gain
    L[i:i+len(sig)] += sig * np.sqrt(0.5 * (1 - pan))
    R[i:i+len(sig)] += sig * np.sqrt(0.5 * (1 + pan))

def tt(d): return np.arange(int(d * SR)) / SR
def env(d, a=0.005, decay=None):
    t = tt(d); e = np.minimum(1, t / a) if a > 0 else np.ones_like(t)
    return e * (np.exp(-t / decay) if decay else np.clip(1 - t / d, 0, 1))
def hz(n): return 440 * 2 ** ((n - 69) / 12)
def saw(f, t): return 2 * ((t * f) % 1) - 1
def sq(f, t): return np.sign(np.sin(2 * np.pi * f * t))
def lowpass(x, a):  # one-pole
    y = np.empty_like(x); acc = 0.0
    for i, v in enumerate(x): acc += a * (v - acc); y[i] = acc
    return y

# ---------- drums ----------
def kick(d=0.45):
    t = tt(d); f = 45 + 110 * np.exp(-t / 0.035)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t / 0.16) + 0.25 * rng.standard_normal(len(t)) * np.exp(-t / 0.004)
def clap(d=0.25):
    t = tt(d); n = rng.standard_normal(len(t))
    e = np.exp(-t / 0.06) + sum(np.exp(-(t - o) / 0.008) * (t >= o) for o in (0.0, 0.011, 0.022))
    x = n * e; return x - lowpass(x, 0.12)
def hat(d=0.06, open_=False):
    t = tt(0.22 if open_ else d); n = rng.standard_normal(len(t))
    x = n - lowpass(n, 0.5); return x * np.exp(-t / (0.07 if open_ else 0.012))
def impact(d=2.2):
    t = tt(d); f = 30 + 90 * np.exp(-t / 0.08)
    boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.5)
    noise = rng.standard_normal(len(t)); noise = lowpass(noise, 0.08) * np.exp(-t / 0.35) * 3
    return np.tanh(1.6 * (boom + noise))
def riser(d):
    t = tt(d); n = rng.standard_normal(len(t)); k = t / d
    hp = n - lowpass(n, 0.05 + 0.5 * k.mean())
    sweep = saw(200 + 1800 * k ** 2, t) * 0.25
    return (hp * 0.6 + sweep) * k ** 2
def whoosh(d=0.6):
    t = tt(d); n = rng.standard_normal(len(t)); e = np.sin(np.pi * t / d) ** 2
    return lowpass(n, 0.15) * e * 2
def sparkle(d=0.5, base=84):
    out = np.zeros(int(d * SR)); t = tt(d)
    for j, n in enumerate([base, base + 4, base + 7, base + 12]):
        i = int(j * 0.045 * SR); seg = np.sin(2 * np.pi * hz(n) * t[: len(out) - i]) * np.exp(-t[: len(out) - i] / 0.12)
        out[i:] += seg * 0.5
    return out
def click():
    t = tt(0.03); return np.sin(2 * np.pi * 2400 * t) * np.exp(-t / 0.004) + 0.4 * rng.standard_normal(len(t)) * np.exp(-t / 0.002)
def thump():
    t = tt(0.5); f = 60 + 160 * np.exp(-t / 0.03)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.18)

# ---------- harmony (A minor: Am F C G) ----------
BPM = 120; B = 60 / BPM; T0 = 4.6
prog = [(57, [57, 60, 64]), (53, [53, 57, 60]), (48, [55, 60, 64]), (55, [55, 59, 62])]  # bass root, chord

def bass_note(n, d):
    t = tt(d); x = saw(hz(n - 12), t) + 0.5 * sq(hz(n - 12) * 1.003, t)
    x = lowpass(x, 0.06) * env(d, 0.004, 0.22) * 1.4
    return np.tanh(x)
def pluck(n, d=0.24):
    t = tt(d); x = saw(hz(n), t) + saw(hz(n) * 1.006, t)
    return lowpass(x, 0.25) * env(d, 0.002, 0.08) * 0.5
def pad(notes, d):
    t = tt(d); x = sum(saw(hz(n) * dt, t) for n in notes for dt in (0.995, 1.005))
    a = np.minimum(1, t / 0.3) * np.minimum(1, (d - t) / 0.3)
    return lowpass(x, 0.03) * a * 0.18

# ---------- INTRO (0–4.6): tension ----------
t = tt(4.6)
drone = (np.sin(2 * np.pi * hz(33) * t) + 0.5 * saw(hz(45), t)) * np.minimum(1, t / 1.5)
drone = lowpass(drone, 0.02) * 0.22
put(drone, 0)
for k in range(8):  # ticking pulse
    put(hat(), 0.4 + k * 0.4, pan=0.3 * (-1) ** k, gain=0.35)
for k in range(20):  # typing clicks
    put(click(), 0.9 + k * 0.11, pan=rng.uniform(-.5, .5), gain=0.25)
put(riser(1.0), 2.55, gain=0.55)
put(impact(), 3.55, gain=0.9)
for k in range(4):  # glitch stutter
    put(sq(hz(81 + k * 3), tt(0.05)) * 0.15, 3.65 + k * 0.08, pan=(-1) ** k * .6)
put(whoosh(0.5), 4.15, gain=0.6)

# ---------- MAIN (4.6–19.6) ----------
def bar_section(start, end, arp_style=0, full=True):
    nb = int(round((end - start) / B))
    for b in range(nb):
        tb = start + b * B
        if tb >= end - 1e-6: break
        bar = int(b // 4); ch = prog[bar % 4]
        if full or b % 2 == 0: put(kick(), tb, gain=0.95)
        if b % 2 == 1: put(clap(), tb, gain=0.55, pan=0.05)
        put(hat(), tb + B / 2, gain=0.3, pan=0.35)
        if b % 4 == 3: put(hat(open_=True), tb + B / 2, gain=0.22, pan=-0.3)
        # offbeat bass (classic pumping)
        put(bass_note(ch[0], B / 2 * 0.95), tb + B / 2, gain=0.5)
        # arp in 16ths
        notes = ch[1] + [ch[1][0] + 12]
        pattern = [0, 1, 2, 3, 2, 1, 3, 2] if arp_style == 0 else [3, 0, 2, 0, 1, 0, 2, 3]
        for s in range(4):
            n = notes[pattern[(b * 4 + s) % 8] % len(notes)] + 12
            put(pluck(n + (12 if arp_style else 0), 0.18), tb + s * B / 4, pan=0.4 * ((s % 2) * 2 - 1), gain=0.22)
        if b % 4 == 0: put(pad(ch[1], 4 * B), tb, gain=1.0)

bar_section(T0, 14.6)                  # Stemo + models
put(whoosh(0.7), 13.9, gain=0.6)
bar_section(14.6, 18.6, arp_style=1)   # coding platform (bleepier)
put(riser(1.25), 18.6, gain=0.6)
for k in range(5): put(kick(0.2), 18.6 + k * 0.25, gain=0.4 + k * 0.1)  # snare-roll style build
for k in range(8): put(clap(0.1), 19.1 + k * 0.0938, gain=0.25 + k * 0.05)

# scene accents
put(whoosh(0.8), 4.55, gain=0.7)
put(sparkle(0.6, 88), 5.6, pan=0.4, gain=0.4)            # speech bubble
put(sparkle(0.4, 91), 8.9, gain=0.3)                     # loop chip
for tland in (10.4, 11.0, 11.6):                         # model landings
    put(thump(), tland + 0.56, gain=0.7); put(sparkle(0.4, 84 + int((tland - 10.4) * 5)), tland + 0.56, gain=0.3)
for k, tb in enumerate([16.5, 16.8, 17.0, 17.6, 18.4]):   # block highlights
    put(pluck(84 + [0, 3, 7, 10, 12][k], 0.25), tb, gain=0.35)
put(sparkle(0.9, 96), 18.45, gain=0.5)                   # confetti

# ---------- FINALE (19.85–24.2) ----------
put(impact(2.6), 19.85, gain=1.0)
bar_section(19.85, 23.35)
put(pad([57, 60, 64, 69], 3.5), 19.85, gain=1.4)
put(impact(1.2), 23.35, gain=0.8)
put(pad([57, 64, 69, 72], 0.85), 23.35, gain=1.5)

# ---------- master ----------
mix = np.stack([L, R], 1)
fade = np.ones(N); fi = int(0.6 * SR); fade[-fi:] = np.linspace(1, 0, fi)
mix *= fade[:, None]
mix = np.tanh(mix * 1.2)                        # soft clip / glue
mix /= np.abs(mix).max() / 0.92
out = (mix * 32767).astype('<i2')
with wave.open(sys.argv[1] if len(sys.argv) > 1 else 'music.wav', 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(out.tobytes())
print('ok', DUR)
