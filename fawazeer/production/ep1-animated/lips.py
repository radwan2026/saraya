"""Build a still base frame + mouth-shape variants for each character.

For every character: pick a closed-mouth base frame whose head pose matches the
talking frames best, then take frames with increasing mouth opening, align
each one to the base with a similarity transform fitted on stable face
landmarks (eyes, brows, nose, forehead), and blend only the mouth/chin region
into the base. Output: lips/<name>/0..K.webp (0 = closed) and lips/meta.json.
"""
import json, sys, os
import numpy as np, cv2
from PIL import Image

LM = json.load(open(sys.argv[1]))           # landmarks per character/frame (MediaPipe)
SRC = "out"                                  # keyed frames: out/<name>/NNN.webp
DST = "lips"
STABLE = [33, 133, 362, 263, 168, 6, 197, 195, 5, 4, 1, 10, 151, 9, 8,
          70, 300, 105, 334, 107, 336, 46, 276, 159, 386, 145, 374]
OUTER = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
CHIN = [152, 148, 176, 149, 150, 377, 400, 378, 379, 200, 199, 175]
TARGETS = [0.2, 0.42, 0.66, 0.92]            # fractions of usable max opening
EXCLUDE = {k: set() for k in LM}
EXCLUDE["abufatin"] = set(range(0, 117))      # hand on chin in the opening "thinking" pose

def fit(src, dst):
    """Umeyama similarity: returns 2x3 matrix mapping src->dst."""
    mu_s, mu_d = src.mean(0), dst.mean(0)
    s, d = src - mu_s, dst - mu_d
    U, S, Vt = np.linalg.svd(d.T @ s / len(src))
    D = np.eye(2)
    if np.linalg.det(U @ Vt) < 0: D[1, 1] = -1
    R = U @ D @ Vt
    sc = np.trace(np.diag(S) @ D) / (s ** 2).sum(1).mean()
    t = mu_d - sc * R @ mu_s
    return np.hstack([sc * R, t[:, None]])

def apply(M, p): return p @ M[:, :2].T + M[:, 2]

def load(n, i):
    return np.asarray(Image.open(f"{SRC}/{n}/{i:03d}.webp").convert("RGBA")).astype(np.float32)

def openness(lm):
    return np.linalg.norm(lm[13] - lm[14]) / np.linalg.norm(lm[61] - lm[291])

def build(n):
    F = [np.array(f["lm"]) for f in LM[n]]
    N = len(F)
    ok = [i for i in range(N) if i not in EXCLUDE[n]]
    op = np.array([openness(l) for l in F])
    iod = np.median([np.linalg.norm(l[33] - l[263]) for l in F])
    def resid(i, r):
        M = fit(F[i][STABLE], F[r][STABLE])
        return np.abs(apply(M, F[i][STABLE]) - F[r][STABLE]).mean() / iod, M
    talking = [i for i in ok if op[i] > 0.12]
    closed = [i for i in ok if op[i] < 0.04]
    best = None
    for r in closed[::2]:
        rs = np.array([resid(i, r)[0] for i in talking])
        score = np.sort(rs)[: max(8, len(rs) // 3)].mean()
        if best is None or score < best[0]: best = (score, r)
    ref = best[1]
    R = {i: resid(i, ref) for i in ok}
    rv = np.array([R[i][0] for i in ok])
    pool = [i for i in ok if R[i][0] <= np.percentile(rv, 40)]
    omax = np.percentile([op[i] for i in pool], 95)
    picks = []
    for tg in TARGETS:
        tgt = tg * omax
        c = min((i for i in pool if i not in picks),
                key=lambda i: abs(op[i] - tgt) / omax + 2.5 * R[i][0])
        picks.append(c)
    base = load(n, ref)
    H, W = base.shape[:2]
    os.makedirs(f"{DST}/{n}", exist_ok=True)
    Image.fromarray(base.astype(np.uint8)).save(f"{DST}/{n}/0.webp", quality=90)
    rl = F[ref]
    info = []
    for k, i in enumerate(picks, 1):
        M = R[i][1]
        img = load(n, i)
        prem = img.copy(); prem[..., :3] *= prem[..., 3:4] / 255
        warped = cv2.warpAffine(prem, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=0)
        cl = apply(M, F[i])
        pts = np.vstack([rl[OUTER], cl[OUTER], rl[CHIN], cl[CHIN]]).astype(np.float32)
        hull = cv2.convexHull(pts).astype(np.int32)
        mask = np.zeros((H, W), np.float32)
        cv2.fillConvexPoly(mask, hull, 1.0)
        mask = cv2.dilate(mask, np.ones((3, 3)), iterations=max(1, int(iod * .10)))
        mask = cv2.GaussianBlur(mask, (0, 0), iod * .07)[..., None]
        bp = base.copy(); bp[..., :3] *= bp[..., 3:4] / 255
        out = bp * (1 - mask) + warped * mask
        a = np.clip(out[..., 3:4], 1e-3, 255)
        out[..., :3] = np.where(a > 1, out[..., :3] * 255 / a, 0)
        Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(f"{DST}/{n}/{k}.webp", quality=90)
        info.append({"frame": i, "open": round(float(op[i]), 3), "resid": round(float(R[i][0]), 4)})
    print(n, "ref", ref, "open", round(float(op[ref]), 3), "picks", info, flush=True)
    return {"ref": int(ref), "levels": len(picks) + 1, "w": W, "h": H, "picks": info}

if __name__ == "__main__":
    names = sys.argv[2:] or list(LM)
    meta = json.load(open(f"{DST}/meta.json")) if os.path.exists(f"{DST}/meta.json") else {}
    for n in names: meta[n] = build(n)
    json.dump(meta, open(f"{DST}/meta.json", "w"), indent=1)
