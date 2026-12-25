"""Synthesize viseme (mouth-shape) images for a character from one still.

The still keeps everything fixed except a small region around the mouth:
a smooth displacement field opens the jaw / spreads or rounds the lips, then
the mouth cavity (teeth, tongue) is painted between the displaced inner lips.

Classes (grouped from the Arabic letter chart):
  X rest  | M ب م | F ف | O و ش ص | E ت ث ذ ز س ض ي | A ا أ ح ع ه ق ك ط | D ج د ر خ غ ل ن ظ
"""
import json, sys, os
import numpy as np, cv2
from PIL import Image

UI = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308]      # upper inner lip, corner->corner
LI = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308]      # lower inner lip, corner->corner
CLASSES = ["X", "M", "F", "O", "E", "A", "D"]
# J jaw drop, S spread (per corner), R rounding (corners in), U upper-lip raise : fractions of mouth width
P = {
    "X": dict(J=0, S=0, R=0, U=0, ut=0, lt=0, tongue=0),
    "M": dict(J=-.012, S=-.01, R=0, U=0, ut=0, lt=0, tongue=0),
    "F": dict(J=.05, S=.01, R=0, U=.03, ut=.85, lt=0, tongue=0),
    "O": dict(J=.15, S=0, R=.17, U=.025, ut=0, lt=0, tongue=.25),
    "E": dict(J=.075, S=.06, R=0, U=.035, ut=.5, lt=.45, tongue=0),
    "A": dict(J=.31, S=.0, R=0, U=.03, ut=.22, lt=0, tongue=.45),
    "D": dict(J=.16, S=.02, R=0, U=.025, ut=.3, lt=0, tongue=.3),
}

def smooth01(x): x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)

def field(shape, lm, prm, fade_ab):
    """Displacement (dx,dy) at every pixel (defined at source positions)."""
    H, W = shape
    L, R_ = lm[61], lm[291]
    c = (L + R_) / 2; hw = np.linalg.norm(R_ - L) / 2; mw = 2 * hw
    u = (R_ - L) / (2 * hw); v = np.array([-u[1], u[0]])
    if v[1] < 0: v = -v                                       # v points down the face
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    px, py = xx - c[0], yy - c[1]
    s = (px * u[0] + py * u[1]) / hw                          # -1..1 across the mouth
    t = px * v[0] + py * v[1]                                 # px below the corner line
    # follow the real (curved) lip line
    q = lm[UI] - c; si = (q @ u) / hw; ti = q @ v; o = np.argsort(si)
    t = t - np.interp(s, si[o], ti[o])
    lens = np.clip(1 - s * s, 0, 1) ** .65                    # opening tapers to the corners
    broad = np.exp(-(np.abs(s) / 1.25) ** 4)                  # chin moves as a block
    wb = smooth01((t - .05 * mw) / (.25 * mw))
    fx = lens * (1 - wb) + broad * wb
    # jaw: full at the lower lip, fades to 0 at the chin line, 0 above the lip line
    below = smooth01((t + 1.5) / 3.0)
    fa, fb = fade_ab
    fade = 1 - smooth01((t - fa) / max(1, fb - fa))
    jaw = prm["J"] * mw * fx * below * fade
    # upper lip raise: just above the lip line, fades within the mustache
    above = (1 - below) * np.exp(-np.clip(-t, 0, None) / (.12 * mw))
    up = -prm["U"] * mw * lens * above
    # corners: spread (+) or round (-), gaussian around each corner
    g = np.exp(-((np.abs(s) - 1) ** 2) / .18 - (t / (.22 * mw)) ** 2)
    side = (prm["S"] - prm["R"]) * mw * np.sign(s) * g
    # rounding also pushes the lips slightly toward the centre vertically (pucker)
    dv = jaw + up
    dx = u[0] * side + v[0] * dv
    dy = u[1] * side + v[1] * dv
    return dx.astype(np.float32), dy.astype(np.float32), (c, u, v, mw)

def warp(img, dx, dy):
    H, W = dx.shape
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    qx, qy = xx.copy(), yy.copy()
    for _ in range(6):                                        # invert p = q + D(q)
        sx = cv2.remap(dx, qx, qy, cv2.INTER_LINEAR); sy = cv2.remap(dy, qx, qy, cv2.INTER_LINEAR)
        qx, qy = xx - sx, yy - sy
    return cv2.remap(img, qx, qy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

def disp_pts(pts, dx, dy):
    out = []
    for x, y in pts:
        xi, yi = int(round(x)), int(round(y))
        out.append([x + dx[yi, xi], y + dy[yi, xi]])
    return np.array(out, np.float32)

def paint_cavity(img, up, lo, prm, frame, ss=4):
    """Paint mouth interior between displaced inner lips (RGBA float image)."""
    c, u, v, mw = frame
    poly = np.vstack([up, lo[::-1]])
    gap = (lo - up) @ v
    if gap.max() < 1.0: return img
    x0, y0 = np.floor(poly.min(0)).astype(int) - 4
    x1, y1 = np.ceil(poly.max(0)).astype(int) + 4
    w, h = x1 - x0, y1 - y0
    m = np.zeros((h * ss, w * ss), np.uint8)
    cv2.fillPoly(m, [((poly - [x0, y0]) * ss).astype(np.int32)], 255, cv2.LINE_AA)
    yy, xx = np.mgrid[0:h * ss, 0:w * ss].astype(np.float32) / ss
    # depth coordinate inside the cavity: 0 at upper lip -> 1 at lower lip
    ux = np.interp(xx[0] + x0, up[:, 0], up[:, 1]) if up[0, 0] < up[-1, 0] else np.interp(xx[0] + x0, up[::-1, 0], up[::-1, 1])
    lx = np.interp(xx[0] + x0, lo[:, 0], lo[:, 1]) if lo[0, 0] < lo[-1, 0] else np.interp(xx[0] + x0, lo[::-1, 0], lo[::-1, 1])
    yabs = yy + y0
    d = np.clip((yabs - ux[None]) / np.maximum(lx - ux, .5)[None], 0, 1)
    col = np.zeros((h * ss, w * ss, 3), np.float32)
    dark = np.array([52, 16, 20], np.float32); deep = np.array([28, 8, 12], np.float32)
    col[:] = dark * (1 - d[..., None] * .4) + deep * (d[..., None] * .4)
    if prm["tongue"]:
        tg = smooth01((d - (1 - prm["tongue"])) / .25)[..., None]
        col = col * (1 - tg) + np.array([168, 70, 72], np.float32) * tg
    gap_x = np.maximum(lx - ux, 0)[None]
    if prm["ut"]:
        th = np.minimum(gap_x * prm["ut"], .085 * mw)
        tm = smooth01((ux[None] + th - yabs) / 1.2)[..., None]
        xs = (xx[0] + x0 - up[:, 0].min()) / max(1, up[:, 0].max() - up[:, 0].min()); cf = .72 + .28 * np.clip(1 - (2 * xs - 1) ** 2, 0, 1)
        teeth = np.array([228, 220, 204], np.float32) * (cf[None] * (1 - .15 * (yabs - ux[None]) / np.maximum(th, 1)))[..., None]
        col = col * (1 - tm) + teeth * tm
    if prm["lt"]:
        th = np.minimum(gap_x * prm["lt"], .07 * mw)
        tm = smooth01((yabs - (lx[None] - th)) / 1.2)[..., None]
        col = col * (1 - tm) + np.array([210, 200, 186], np.float32) * tm
    a = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), ss * .35)
    col_s = cv2.resize(col, (w, h), interpolation=cv2.INTER_AREA)
    a_s = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)[..., None]
    reg = img[y0:y1, x0:x1]
    reg[..., :3] = reg[..., :3] * (1 - a_s) + col_s * a_s
    # thin dark inner lip line along the cavity edge
    edge = cv2.morphologyEx((a_s[..., 0] > .5).astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)).astype(np.float32)
    edge = cv2.GaussianBlur(edge, (0, 0), .6)[..., None] * .45
    reg[..., :3] = reg[..., :3] * (1 - edge) + np.array([70, 25, 25]) * edge
    return img

def build(src, lm, out_dir, fade=None, jscale=1.0):
    img = np.asarray(Image.open(src).convert("RGBA")).astype(np.float32)
    H, W = img.shape[:2]
    lm = np.asarray(lm, np.float32)
    os.makedirs(out_dir, exist_ok=True)
    mw = np.linalg.norm(lm[291] - lm[61])
    for k, cls in enumerate(CLASSES):
        prm = dict(P[cls]); prm["J"] *= jscale
        if fade is None:                                      # chin moves with the jaw, neck stays
            c0 = (lm[61] + lm[291]) / 2; uu = (lm[291] - lm[61]) / mw; vv = np.array([-uu[1], uu[0]]); vv = vv if vv[1] > 0 else -vv
            tc = float((lm[152] - c0) @ vv); fade = (tc, tc + .45 * mw)
        dx, dy, frame = field((H, W), lm, prm, fade)
        out = warp(img, dx, dy)
        up = disp_pts(lm[UI] - frame[2] * 2.5, dx, dy) + frame[2] * 2.5
        lo = disp_pts(lm[LI] + frame[2] * 2.5, dx, dy) - frame[2] * 2.5
        # inner lips start coincident: give the upper lip the raise and the lower lip the drop explicitly
        out = paint_cavity(out, up, lo, prm, frame)
        Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(f"{out_dir}/{k}.webp", quality=92)
    return {"classes": CLASSES, "w": W, "h": H}

if __name__ == "__main__":
    src, lmf, out = sys.argv[1:4]
    fade = tuple(map(float, sys.argv[4].split(","))) if len(sys.argv) > 4 else None
    js = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
    print(build(src, json.load(open(lmf)), out, fade, js))
