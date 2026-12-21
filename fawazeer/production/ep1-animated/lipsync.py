# Mouth level (0..4) per 1/25 s for every spoken line, from the line's own audio clip.
import json, numpy as np, soundfile as sf
T = json.load(open("timeline.json"))
lip = {}
for e in T["events"]:
    if e["type"] != "line": continue
    x, sr = sf.read(f"audio/{e['id']}.wav")
    if x.ndim > 1: x = x.mean(1)
    hop = sr // 25; win = int(sr * .045)
    n = int(np.ceil(len(x) / hop))
    r = np.array([np.sqrt(np.mean(x[i*hop:i*hop+win]**2) + 1e-12) for i in range(n)])
    v = np.clip(r / np.percentile(r, 95), 0, 1.2)
    lv = np.searchsorted([.15, .42, .68, .92], v, side='right')
    lv = np.concatenate([lv[1:], [0]])          # mouth leads the sound by one frame
    lip[e["id"]] = lv.tolist()
    print(e["id"], e["who"], np.bincount(lv, minlength=5))
T["lip"] = lip
json.dump(T, open("timeline.json", "w"), ensure_ascii=False)
