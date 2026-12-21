# Letter-level viseme track (25 fps) per spoken line, from recognized words + the letter chart groups.
import json, re, numpy as np, soundfile as sf
CL = ["X", "M", "F", "O", "E", "A", "D"]
G = {}
for ch in "بم": G[ch] = "M"
for ch in "ف": G[ch] = "F"
for ch in "وشص": G[ch] = "O"
for ch in "تثذزسضي": G[ch] = "E"
for ch in "اأإآءئؤعحهةقكطى": G[ch] = "A"
for ch in "جدرخغلنظ": G[ch] = "D"
FATHA, DAMMA, KASRA, SUKUN, SHADDA = "\u064e", "\u064f", "\u0650", "\u0652", "\u0651"
TANWEEN = {"\u064b": "A", "\u064c": "O", "\u064d": "E"}
LONG = set("اوىي")

def units(word):
    """(class, weight) sequence for a word."""
    w = re.sub(r"[^\u0621-\u0652]", "", word)
    seq = []
    i = 0
    while i < len(w):
        ch = w[i]
        if ch not in G: i += 1; continue
        marks = ""
        j = i + 1
        while j < len(w) and "\u064b" <= w[j] <= "\u0652": marks += w[j]; j += 1
        is_vowel_letter = ch in LONG and seq and i > 0
        seq.append((G[ch], 1.4 if is_vowel_letter else 1.0 * (1.6 if SHADDA in marks else 1)))
        nxt = w[j] if j < len(w) else None
        if FATHA in marks: seq.append(("D", .7))
        elif DAMMA in marks: seq.append(("O", .7))
        elif KASRA in marks: seq.append(("E", .7))
        elif any(t in marks for t in TANWEEN): seq.append((TANWEEN[[t for t in TANWEEN if t in marks][0]], .8))
        elif SUKUN in marks or nxt is None or nxt in LONG or ch in LONG: pass
        else: seq.append(("D", .6))           # implicit short vowel
        i = j
    return seq

T = json.load(open("timeline.json"))
Wd = json.load(open("words.json"))
vis = {}
for e in T["events"]:
    if e["type"] != "line": continue
    x, sr = sf.read(f"audio/{e['id']}.wav")
    if x.ndim > 1: x = x.mean(1)
    hop = sr // 25; n = int(np.ceil(len(x) / hop))
    rms = np.array([np.sqrt(np.mean(x[i*hop:i*hop+int(sr*.045)]**2) + 1e-12) for i in range(n)])
    loud = rms / np.percentile(rms, 95)
    track = ["X"] * n
    for s, en, word in Wd[e["id"]]:
        u = units(word)
        if not u: continue
        tot = sum(wt for _, wt in u); t = s
        for c, wt in u:
            d = (en - s) * wt / tot
            for f in range(int(round(t * 25)), int(round((t + d) * 25))):
                if 0 <= f < n: track[f] = c
            t += d
    for f in range(n):
        if loud[f] < .07: track[f] = "X"          # silence closes the mouth
    track = track[1:] + ["X"]                      # mouth leads the sound by one frame
    vis[e["id"]] = [CL.index(c) for c in track]
    print(e["id"], "".join(track)[:110])
T["vis"] = vis
json.dump(T, open("timeline.json", "w"), ensure_ascii=False)
