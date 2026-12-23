"""Cut the seated reference art into soft-edged, separately movable layers.

Reads art/*.png (green screen) and writes public/rig/ and src/monster/rig.json, which says
where each layer sits in the atlas and in the art:
  atlas.webp  colour for every layer, bled past its edges
  shape.webp  coverage for every layer
  aux.webp    half size: R fur mask, G soft inner volume, B strand noise
  fur.bin     groomed strands: uint16 x, y, angle, length, seed per strand
  wool.webp   a repeating piece of coat, for the back and sides he shows in a twirl

Needs numpy, scipy, pillow and opencv-python-headless. Run it only when the
art or the cuts change; the output is committed.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "..", "public", "rig")
DEBUG = os.environ.get("RIG_DEBUG")
N = 1024
YY, XX = np.mgrid[0:N, 0:N].astype(np.float32)
rng = np.random.default_rng(676)


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s)


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def matte(name):
    """Known-background matting: solve colour and coverage per pixel."""
    path = os.path.join(ROOT, name + ".png")
    I = cv2.imread(path)[:, :, ::-1].astype(np.float32)
    G, M = I[..., 1], np.maximum(I[..., 0], I[..., 2])
    sure = ~nd.binary_dilation(G - M > 18, iterations=5)
    lab, n = nd.label(sure)
    sure = lab == 1 + np.argmax(nd.sum(sure, lab, range(1, n + 1)))
    F, done = np.zeros_like(I), np.zeros((N, N), bool)
    for s in (3, 6, 12, 30, 90):
        w = blur(sure.astype(np.float32), s)
        f = blur(I * sure[..., None], s) / (w[..., None] + 1e-6)
        use = ~done & (w > 0.02)
        F[use], done = f[use], done | use
    F[~done] = (190, 165, 215)
    BG = np.array([0, 252, 0], np.float32)
    v = F - BG
    a = np.clip(((I - BG) * v).sum(-1) / ((v * v).sum(-1) + 1e-6), 0, 1)
    # The floor shadow is dark green. It is not fur.
    a[(M < 62) & (G > M * 1.35)] = 0
    a = np.where(sure, 1, a)
    a = np.clip((a - 0.06) / 0.88, 0, 1)
    A = a[..., None]
    C = np.where(A > 0.25, (I - (1 - A) * BG) / np.maximum(A, 0.25), F)
    # Keep the local fur hue at the rim instead of a green or magenta cast.
    k = np.clip((A - 0.35) / 0.6, 0, 1)
    lum = np.clip(C.mean(-1, keepdims=True) / (F.mean(-1, keepdims=True) + 1), 0.72, 1.3)
    C = C * k + F * lum * (1 - k)
    edge = smooth(blur(1 - sure.astype(np.float32), 2), 0, 0.3)[..., None]
    ratio = F[..., 1:2] / (np.maximum(F[..., 0:1], F[..., 2:3]) + 1)
    lim = np.maximum(C[..., 0:1], C[..., 2:3]) * np.minimum(ratio * 1.04, 0.97)
    G2 = np.clip(C[..., 1:2], lim * 0.9, lim)
    C[..., 1:2] = C[..., 1:2] * (1 - edge) + G2 * edge
    C = np.where(sure[..., None] & (edge < 0.01), I, C)
    # The screen also tints the outer coat. Borrow the hue from further in.
    inward = nd.distance_transform_edt(a > 0.5)
    deep = (inward > 13).astype(np.float32)
    hue, got = np.zeros_like(C), np.zeros((N, N, 1), np.float32)
    for s in (7, 14, 34):
        w = blur(deep, s)[..., None]
        k = smooth(w, 0.01, 0.15) * (1 - got)
        hue, got = hue + blur(C * deep[..., None], s) / (w + 1e-5) * k, got + k
    lum = C @ np.array([0.35, 0.4, 0.25], np.float32) / (hue @ np.array([0.35, 0.4, 0.25], np.float32) + 1)
    k = (1 - smooth(inward, 5, 15))[..., None] * got * 0.85
    C = C * (1 - k) + hue * np.clip(lum, 0.5, 1.28)[..., None] * k
    return np.clip(C, 0, 255).astype(np.float32), a.astype(np.float32)


def poly(points, feather=0.0):
    im = Image.new("L", (N * 2, N * 2))
    ImageDraw.Draw(im).polygon([(x * 2, y * 2) for x, y in points], fill=255)
    m = np.asarray(im.resize((N, N), Image.BOX), np.float32) / 255
    return blur(m, feather) if feather else m


def ellipse(cx, cy, rx, ry, roll=0.0, soft=0.12):
    c, s = np.cos(roll), np.sin(roll)
    x, y = XX - cx, YY - cy
    d = np.hypot((x * c + y * s) / rx, (y * c - x * s) / ry)
    return 1 - smooth(d, 1 - soft, 1 + soft)


def flow(C, a):
    """Local lie of the fur from the structure tensor, combed outward."""
    g = blur(C.mean(-1), 0.8)
    gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    w = smooth(a, 0.9, 1)
    xx, yy, xy = (blur(q * w, 6) for q in (gx * gx, gy * gy, gx * gy))
    t = 0.5 * np.arctan2(2 * xy, xx - yy) + np.pi / 2
    strength = np.hypot(xx - yy, 2 * xy) / (xx + yy + 1e-3)
    return np.cos(t), np.sin(t), strength


def comb(vx, vy, strength, cx, cy, down):
    """Give the undirected flow a sense, leaning on outward and down."""
    px, py = XX - cx, YY - cy
    r = np.hypot(px, py) + 1
    px, py = px / r, py / r + down
    r = np.hypot(px, py) + 1e-3
    px, py = px / r, py / r
    s = np.where(vx * px + vy * py < 0, -1, 1)
    k = np.clip(strength * 1.7, 0.15, 0.85)
    x, y = vx * s * k + px * (1 - k), vy * s * k + py * (1 - k)
    x, y = blur(x, 5), blur(y, 5)
    r = np.hypot(x, y) + 1e-6
    return x / r, y / r


def strands_noise(vx, vy, steps=11):
    """Noise drawn out along the fur, so cuts fray like hair."""
    n = rng.random((N, N)).astype(np.float32)
    n = blur(n, 0.8)
    acc, X, Y, X2, Y2 = n.copy(), XX.copy(), YY.copy(), XX.copy(), YY.copy()
    for _ in range(steps):
        for P, Q, d in ((X, Y, 1), (X2, Y2, -1)):
            P += d * cv2.remap(vx, P, Q, 1)
            Q += d * cv2.remap(vy, P, Q, 1)
            acc += cv2.remap(n, P, Q, 1, borderMode=cv2.BORDER_REFLECT)
    acc = (acc - acc.mean()) / acc.std()
    return np.clip(0.5 + acc * 0.23, 0, 1)


def thatch(C, hole, pool, dx, dy, low, seed, size=62, step=15, gain=1.0):
    """Lay overlapping tufts of real fur over hole, lowest first, along dx, dy."""
    r = np.random.default_rng(seed)
    h = size // 2
    out = low.copy()
    ys, xs = np.nonzero(hole > 0.01)
    spots = [(y + r.uniform(-6, 6), x + r.uniform(-6, 6))
             for y in range(ys.min() - h, ys.max() + h, step) for x in range(xs.min() - h, xs.max() + h, step)]
    reach = cv2.dilate((hole > 0.01).astype(np.uint8), np.ones((size, size)))
    spots = [(y, x) for y, x in spots if h < y < N - h - 1 and h < x < N - h - 1 and reach[int(y), int(x)]]
    spots.sort(key=lambda p: -(p[0] + r.uniform(-9, 9)))
    sites = []
    for S, mask, ax, ay in pool:
        ok = cv2.erode(mask.astype(np.uint8), np.ones((int(size * 0.85), int(size * 0.7))))
        py, px = np.nonzero(ok)
        if not len(py):
            continue
        i = r.choice(len(py), min(400, len(py)), replace=False)
        sites += [(S, q, p, np.arctan2(ay[q, p], ax[q, p])) for q, p in zip(py[i], px[i])]
    angles = np.array([q[3] for q in sites])
    v, u = np.mgrid[-h:h + 1, -h:h + 1].astype(np.float32) / h
    for y, x in spots:
        yi, xi = int(y), int(x)
        want = np.arctan2(dy[yi, xi], dx[yi, xi]) + r.normal(0, 0.1)
        off = np.abs((angles - want + np.pi) % (2 * np.pi) - np.pi)
        near = np.argsort(off)[:40]
        S, q, p, ang = sites[near[r.integers(len(near))]]
        turn_by = (ang - want + np.pi) % (2 * np.pi) - np.pi
        M = cv2.getRotationMatrix2D((float(p), float(q)), np.degrees(turn_by), 1)
        M[:, 2] += (h - p, h - q)
        P = cv2.warpAffine(S, M, (size + 1, size + 1), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)
        P, n = P[..., :3], P[..., 3]
        along = u * np.cos(want) + v * np.sin(want)
        across = -u * np.sin(want) + v * np.cos(want)
        w = smooth(-along + 0.62 - np.abs(across) ** 2 * 0.7 + (n - 0.5) * 0.95, -0.12, 0.2)
        w = (w * smooth(1 - np.abs(across), 0.05, 0.4) * smooth(1 + along, 0.02, 0.5))[..., None]
        t = np.s_[yi - h:yi + h + 1, xi - h:xi + h + 1]
        out[t] = out[t] * (1 - w) + (low[t] + P * gain) * w
    return np.clip(out, 0, 255)


def detail(C, n, s=22):
    """Fur texture without its broad light and shade, plus its strand noise."""
    return np.dstack([C - blur(C, s), n]).astype(np.float32)


def tone(C, ok, sizes=(14, 40, 110)):
    """Broad colour of the pixels in ok, carried smoothly everywhere else."""
    out, done = np.zeros_like(C), np.zeros((N, N, 1), np.float32)
    for s in sizes:
        w = blur(ok.astype(np.float32), s)
        f = blur(C * ok[..., None], s) / (w[..., None] + 1e-5)
        k = smooth(w, 0.02, 0.3)[..., None] if s != sizes[-1] else 1
        out, done = out + f * k * (1 - done), done + k * (1 - done)
    return out


def largest(a, thin=0):
    """Keep the biggest piece and its soft rim, without wisps up to thin wide."""
    solid = a > 0.35
    if thin:
        solid = cv2.morphologyEx(solid.astype(np.uint8), cv2.MORPH_OPEN,
                                 cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (thin, thin)))
    lab, n = nd.label(solid)
    big = lab == 1 + np.argmax(nd.sum(a, lab, range(1, n + 1)))
    rim = 4 + thin * 0.4
    return a * smooth(-nd.distance_transform_edt(~big), -rim, -rim / 4)


def bleed(C, a):
    """Carry edge colour under transparent pixels, so filtering stays clean."""
    out, w = C * a[..., None], a.copy()
    res, done = C.copy(), a > 0.6
    for s in (2, 5, 14, 40):
        d = blur(w, s)
        f = blur(out, s) / (d[..., None] + 1e-6)
        use = ~done & (d > 0.01)
        k = np.clip(a[..., None] / 0.6, 0, 1)
        res[use] = (C * k + f * (1 - k))[use]
        done |= use
    return res


# ---------------------------------------------------------------- the cuts
print("matting")
idle, ia = matte("idle")
opened, oa = matte("open")
chew, _ = matte("chew")
burp, _ = matte("burp")

vx, vy, st = flow(idle, ia)
hx, hy = comb(vx, vy, st, 514, 420, 0.25)
bx, by = comb(vx, vy, st, 512, 560, 0.9)
noise = strands_noise(hx, hy)
noise2 = strands_noise(bx, by)


def fray(mask, n, width):
    """Turn a hard cut into strands. width is the ragged depth in pixels."""
    d = nd.distance_transform_edt(mask > 0.5) - nd.distance_transform_edt(mask <= 0.5)
    return smooth(d / width + (n - 0.5) * 1.5, -0.28, 0.28).astype(np.float32)


CHIN = [(180, 140), (860, 140), (860, 500), (762, 500), (712, 536), (690, 560), (655, 579),
        (610, 594), (560, 601), (515, 604), (470, 601), (420, 596), (372, 588), (340, 572),
        (322, 548), (296, 512), (180, 500)]
HAT = [(476, 268), (500, 256), (520, 236), (548, 224), (585, 215), (606, 218), (634, 240),
       (645, 268), (648, 292), (672, 318), (664, 331), (640, 330), (600, 322), (556, 309),
       (515, 296), (486, 286)]
BAG = [(281, 742), (285, 704), (291, 672), (307, 646), (330, 646), (372, 655), (400, 672),
       (405, 700), (404, 722), (392, 734), (380, 768), (352, 772), (318, 762), (290, 752)]
ARML = [(180, 540), (306, 540), (344, 560), (360, 596), (345, 634), (318, 654), (296, 672),
        (292, 700), (290, 760), (180, 760)]
ARMR = [(850, 530), (712, 540), (676, 566), (664, 602), (676, 640), (694, 668), (700, 690),
        (716, 706), (730, 716), (741, 722), (745, 760), (850, 780)]
PALML = [(180, 455), (290, 455), (318, 520), (356, 566), (372, 608), (340, 650), (300, 655), (180, 640)]
PALMR = [(850, 460), (772, 460), (766, 483), (730, 483), (712, 520), (672, 562), (652, 606), (690, 655), (735, 655), (850, 640)]
LEGL = [(290, 790), (316, 764), (352, 754), (398, 762), (436, 786), (456, 816), (462, 850),
        (452, 900), (290, 910)]
LEGR = [(730, 786), (704, 764), (664, 756), (622, 766), (588, 790), (566, 820), (560, 850),
        (572, 900), (745, 910)]

print("fills")
layers = {}
fur_rgb = lambda C: (C[..., 2] > C[..., 1] + 8) & (C[..., 2] > 95)

# Hat first: the head needs fur where the hat used to sit.
hat = poly(HAT, 0.9) * ia
hatshade = cv2.dilate((poly(HAT) > 0.2).astype(np.uint8), np.ones((9, 9))) > 0
src = (ia > 0.99) & fur_rgb(idle) & (YY < 400) & (YY > 285) & (abs(XX - 505) < 140) & ~hatshade
crown = poly([(446, 268), (480, 262), (515, 268), (560, 272), (610, 284), (650, 306), (680, 330), (640, 352), (440, 330)])
pool = [(detail(idle, noise), src, hx, hy)]
low = tone(idle, src & (YY < 380), (20, 60))
top = thatch(idle, hatshade * 1.0, pool, hx * 0 + (XX - 505) / 120, hy * 0 - 0.75, low, 1, 62, 14)
m = np.maximum(fray(hatshade * 1.0, noise, 7), blur(hatshade * 1.0, 2) * hatshade)[..., None]
headC = idle * (1 - m) + top * m
headA = np.where(hatshade, fray(crown, noise, 9), ia)
headA = np.minimum(headA, np.where(YY > 300, 1, np.maximum(headA, 0)))

# A face with no mouth, under every mouth shape.
lips = cv2.dilate(((poly([(436, 482), (452, 478), (480, 492), (532, 498), (545, 482), (570, 481), (600, 478),
        (600, 500), (572, 514), (530, 520), (480, 514), (440, 498)]) > 0.3)).astype(np.uint8), np.ones((7, 7)))
src = (ia > 0.99) & fur_rgb(idle) & (YY > 505) & (YY < 588) & (abs(XX - 515) < 150) & (lips == 0)
src |= (YY > 466) & (YY < 492) & (abs(XX - 515) < 60) & (lips == 0)
pool = [(detail(headC, noise, 12), src, hx, hy)]
low = tone(headC, (ia > 0.99) & fur_rgb(idle) & (lips == 0) & (YY > 455) & (YY < 560), (9, 22, 60))
fuzz = thatch(headC, lips.astype(np.float32), pool, blur(hx, 9), blur(hy, 9), low, 2, 38, 8, 0.95)
m = np.clip(blur(lips.astype(np.float32), 2.6) * 1.7, 0, 1)[..., None]
blank = headC * (1 - m) + fuzz * m

chin = fray(poly(CHIN), noise, 15)
headA = headA * chin

# Torso from the raised-arm art, with fur regrown behind the head and arms.
bag = cv2.erode(poly(BAG), np.ones((5, 5)))
bag = blur(bag, 0.9)
torso_shape = poly([(330, 560), (372, 520), (440, 500), (512, 495), (590, 500), (655, 520), (694, 560),
                    (716, 620), (732, 690), (739, 750), (734, 800), (712, 842), (668, 866), (600, 878),
                    (512, 882), (424, 878), (356, 866), (312, 842), (294, 800), (289, 750), (293, 690), (308, 620)])
tummy = poly([(470, 540), (512, 534), (556, 540), (606, 566), (640, 606), (652, 660), (650, 725), (622, 775), (570, 806), (512, 814),
              (456, 806), (412, 775), (394, 725), (394, 660), (404, 606), (430, 566)], 5)
on = comb(*flow(opened, oa), 512, 560, 1.4)
opn = strands_noise(*on)
strapzone = poly([(384, 700), (404, 716), (470, 690), (560, 654), (640, 612), (690, 580), (690, 552),
                  (640, 566), (560, 612), (470, 652), (384, 676)]) > 0.1
bagzone = cv2.dilate((poly(BAG) > 0.05).astype(np.uint8), np.ones((13, 13))) > 0
legs = np.maximum(poly(LEGL), poly(LEGR))
legzone = cv2.dilate((legs > 0.02).astype(np.uint8), np.ones((15, 15))) > 0
raised = cv2.dilate((np.maximum(poly(PALML), poly(PALMR)) > 0.3).astype(np.uint8), np.ones((9, 9))) > 0
known = (oa > 0.97) & (poly(CHIN) < 0.01) & (YY > 612) & (YY < 796) & ~raised & ~bagzone & ~legzone
known |= strapzone & (oa > 0.97) & (YY > 598) & ~bagzone
known = nd.binary_opening(known, iterations=2)
tx = (XX - 512) / 330 + 0.12 * np.sin(YY / 23 + XX / 31)
ty = np.full_like(tx, 1.0) / np.hypot(tx, 1)
tx = tx * ty
soft = blur(known.astype(np.float32), 9)
tx, ty = tx * (1 - soft) + on[0] * soft, ty * (1 - soft) + on[1] * soft
tn = strands_noise(tx, ty)
lilac_o = (oa > 0.99) & fur_rgb(opened) & ~strapzone
lilac_i = (ia > 0.99) & fur_rgb(idle) & (YY < 480) & (lips == 0) & ~hatshade & (poly(CHIN) > 0.9)
lilac_i &= (np.hypot(XX - 431, YY - 440) > 60) & (np.hypot(XX - 599, YY - 440) > 60) & (np.hypot(XX - 515, YY - 463) > 40)
coat = [(detail(opened, opn), lilac_o & known, *on), (detail(idle, noise), lilac_i & (YY < 390), hx, hy),
        (detail(opened, opn), lilac_o & (YY > 540) & (np.abs(XX - 512) > 200), *on)]
cream_o = known & ~strapzone & (tummy > 0.95) & ~fur_rgb(opened)
hole = cv2.dilate(((torso_shape > 0.01) & ~known).astype(np.uint8), np.ones((5, 5))).astype(np.float32)
lilac_low = tone(opened, lilac_o & known & (tummy < 0.05))
lilac_low = lilac_low * 0.6 + np.array([176, 148, 198], np.float32) * 0.4
# Uneven light in the pile, paler towards the outline like the real coat.
patchy = blur(rng.standard_normal((N, N)).astype(np.float32), 13)
patchy = patchy / patchy.std() * 7 + 30 * smooth(-nd.distance_transform_edt(torso_shape > 0.5), -46, -4) - 8
lilac_low = lilac_low + patchy[..., None]
cream_low = tone(opened, cream_o)
wool = thatch(opened, hole, coat, tx, ty, lilac_low, 3, 74, 18, 1.1)
down = thatch(opened, hole * (tummy > 0.01), [(detail(opened, opn), cream_o, *on)], tx, ty, cream_low, 4, 58, 15)
mix = smooth(tummy + (tn - 0.5) * 0.9, 0.3, 0.7)[..., None]
under = wool * (1 - mix) + down * mix
m = np.clip(np.maximum(fray(hole, tn, 9), (~known) * 1.0), 0, 1)[..., None]
bodyC = opened * (1 - m) + under * m
bodyA = fray(torso_shape, tn, 12)
natural = known | (nd.binary_dilation(known, iterations=9) & (oa > 0.02) & (np.abs(XX - 512) > 200))
bodyA = np.where(natural & ~hole.astype(bool), np.maximum(oa, 0), bodyA)

# Legs, with the grass blades in the raised-arm art avoided by using idle.
legL, legR = fray(poly(LEGL), noise2, 9) * ia, fray(poly(LEGR), noise2, 9) * ia

# Ragged through the shoulder, clean around the paw.
tight = 3 + 12 * smooth(-YY, -668, -620)
armL, armR = (largest(fray(poly(q), noise2, tight) * ia, 13) for q in (ARML, ARMR))
pn = strands_noise(*comb(*flow(opened, oa), 512, 600, 0.1))
palmLA, palmRA = fray(poly(PALML), pn, 11) * oa, fray(poly(PALMR), pn, 11) * oa
# The raised palms hide the cheeks' lower fur in the art. Trim that away.
for A in (palmLA, palmRA):
    A *= 1 - smooth(poly(CHIN, 3) * (np.abs(XX - 514) < 186), 0.2, 0.8)
    A[:] = largest(A, 13)


def turn(C, a, d):
    """Rotate a raised arm down onto the resting arm's shoulder."""
    M = cv2.getRotationMatrix2D((512 + d * 177, 588), -np.degrees(d * 1.61), 1)
    f = dict(flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    return np.clip(cv2.warpAffine(bleed(C, a), M, (N, N), **f), 0, 255), np.clip(
        cv2.warpAffine(a, M, (N, N), flags=cv2.INTER_CUBIC), 0, 1)


palmL, palmLA = turn(opened, palmLA, -1)
palmR, palmRA = turn(opened, palmRA, 1)

one = np.ones((N, N), np.float32)
# The bag hangs over his knee in the drawing: grow coat where it was.
grey = blur(((poly(LEGL) > 0) & bagzone).astype(np.float32), 1.5)[..., None]
knee = idle * (1 - grey) + tone(idle, (ia > 0.99) & fur_rgb(idle) & (poly(LEGL) > 0.5) & ~bagzone) * grey
layers = {
    "body": (bodyC, bodyA, (278, 480, 752, 896)),
    "legL": (knee, legL, (288, 740, 474, 900)),
    "legR": (idle, legR, (550, 740, 736, 900)),
    "bag": (idle, bag * ia, (274, 638, 414, 780)),
    "armL": (idle, armL, (196, 530, 372, 740)),
    "armR": (idle, armR, (654, 528, 824, 760)),
    "palmL": (palmL, palmLA, (196, 530, 372, 740)),
    "palmR": (palmR, palmRA, (654, 528, 824, 760)),
    "head": (blank, headA, (226, 232, 818, 632)),
    "hat": (idle, hat, (468, 208, 680, 340)),
}
FACE = (318, 366, 712, 630)
HORNS = np.maximum(poly([(318, 372), (318, 250), (360, 245), (396, 320), (380, 350), (356, 374)], 4),
                   poly([(735, 385), (738, 262), (690, 262), (655, 325), (690, 380)], 4))


def furry(C, a):
    """Where a layer's outline is lilac coat, not paw, horn or hat."""
    return blur(smooth(C[..., 2] - C[..., 1], 6, 22) * (a > 0.3), 4) / (blur((a > 0.3) * 1.0, 4) + 1e-3)


def sleeve(i):
    """An arm from the shoulder to the wrist, where all of it is coat, whatever its colour (see arm.ts)."""
    x, y, dx, dy, length = [(335, 588, -0.55, 0.835, 142), (689, 588, 0.56, 0.83, 146)][i]
    return 1 - smooth(((XX - x) * dx + (YY - y) * dy) / length, 0.62, 0.8)


def loosen(C, a, n, horns=0, sure=0):
    """The matte leaves a stepped outline, like card. Round it off and fray it into hair."""
    k = np.maximum(smooth(furry(C, a), 0.45, 0.8) * (1 - horns), sure)
    ragged = fray(blur(a, 5) > 0.55, n - 0.3, 7)
    return a * (1 - k * (1 - ragged))


for k, n in (("armL", noise2), ("armR", noise2), ("palmL", noise2), ("palmR", noise2),
             ("legL", noise2), ("legR", noise2), ("head", noise)):
    C, a, box = layers[k]
    horns, sure = (HORNS, 0) if k == "head" else (0, 0 if k.startswith("leg") else sleeve(k[-1] == "R"))
    layers[k] = (C, loosen(C, a, n, horns, sure).astype(np.float32), box)


def mouth(C, zone, cut, soft):
    """Cover just the lips and what is inside them, not the fur around."""
    diff = blur(np.abs(C - blank).max(-1), 1.4) * (zone > 0.5)
    m = nd.binary_fill_holes(nd.binary_closing(diff > cut, iterations=4))
    m = nd.binary_opening(m, iterations=4)
    lab, n = nd.label(m)
    m = lab == 1 + np.argmax(nd.sum(m, lab, range(1, n + 1)))
    return blur(nd.binary_dilation(m, iterations=1).astype(np.float32), soft)


blank = blank.astype(np.float32)
lipline = blur(lips.astype(np.float32), 2.5)
patches = {
    "smile": (idle, lipline),
    "open": (opened, mouth(opened, ellipse(514, 524, 106, 52, 0, 0.01), 44, 1.3)),
    "chew": (chew, None),
    "ooh": (burp, mouth(burp, ellipse(514, 521, 37, 33, 0, 0.01), 44, 1.3)),
}
for name, (C, a) in patches.items():
    layers[name] = (C, a, FACE)

print("grooming")
fur = np.zeros((N, N), np.float32)
aux = {}
dirs = {"head": (hx, hy), "body": (tx, ty), "legL": (bx, by), "legR": (bx, by), "armL": (bx, by), "armR": (bx, by)}
skin = ellipse(431, 440, 40, 38) + ellipse(599, 441, 40, 38) + ellipse(515, 520, 118, 56) + ellipse(515, 463, 30, 12)
for name, (C, a, box) in layers.items():
    if name in patches or name.startswith("palm"):
        continue
    f = np.zeros((N, N), np.float32)
    if name in dirs:
        lum = C.mean(-1)
        lilac = smooth(C[..., 2] - C[..., 1], 6, 22)
        cream = smooth(C[..., 1] - C[..., 2], 2, 10) * smooth(C[..., 0] - C[..., 1], 34, 18)
        f = blur(np.maximum(lilac, cream if name == "body" else 0) * (a > 0.3), 3)
        if name == "head":
            f *= np.clip(1 - skin, 0, 1)
            f *= 1 - HORNS
        if name == "body":
            f *= 1 - np.clip(blur(strapzone.astype(np.float32), 3), 0, 1)
    aux[name] = (f, blur(np.pad(a, 40)[40:-40, 40:-40], 11), dirs.get(name, (hx, hy)))

print("atlas")
PAD = 6
order = sorted(layers, key=lambda k: -(layers[k][2][3] - layers[k][2][1]))
W, x, y, row, rects = 2048, PAD, PAD, 0, {}
for k in order:
    x0, y0, x1, y1 = layers[k][2]
    w, h = x1 - x0, y1 - y0
    if x + w + PAD > W:
        x, y, row = PAD, y + row + PAD * 2, 0
    rects[k] = [x, y, w, h]
    x, row = x + w + PAD * 2, max(row, h)
H = (y + row + PAD + 7) // 8 * 8
atlas = np.zeros((H, W, 4), np.float32)
auxmap = np.zeros((H, W, 3), np.float32)
for k in order:
    C, a, (x0, y0, x1, y1) = layers[k]
    x, y, w, h = rects[k]
    s = np.s_[y0 - PAD:y1 + PAD, x0 - PAD:x1 + PAD]
    t = np.s_[y - PAD:y + h + PAD, x - PAD:x + w + PAD]
    if a is None:
        atlas[t] = np.dstack([C[s], np.full(C[s].shape[:2], 255)])
        continue
    fade = np.minimum.reduce([XX - x0, x1 - 1 - XX, YY - y0, y1 - 1 - YY])
    a = a * np.clip(fade / 3, 0, 1)
    # Lids and skin around the eyes stay readable under a clear alpha.
    atlas[t] = np.dstack([(C if k in patches else bleed(C, a))[s], a[s] * 255])
    if k in aux:
        f, vol, _ = aux[k]
        n = noise if k == "head" else tn if k == "body" else noise2
        auxmap[t] = np.dstack([f[s], vol[s], n[s]]) * 255

os.makedirs(OUT, exist_ok=True)
# Colour and coverage are separate files: some browsers lose the colour of
# transparent pixels when they decode one image with alpha.
im = Image.fromarray(np.clip(atlas + 0.5, 0, 255).astype(np.uint8))
Image.fromarray(np.asarray(im)[..., :3]).save(os.path.join(OUT, "atlas.webp"), quality=90, method=6)
Image.fromarray(np.asarray(im)[..., 3]).save(os.path.join(OUT, "shape.webp"), quality=90, method=6)
Image.fromarray(np.clip(auxmap, 0, 255).astype(np.uint8)).resize((W // 2, H // 2), Image.BOX).save(
    os.path.join(OUT, "aux.webp"), quality=86, method=6)

print("strands")
COUNT = {"head": 5200, "body": 2600, "armL": 1300, "armR": 1300, "legL": 700, "legR": 700}
# Hairs along each outline, leaning out over it, or it would look cut out with scissors.
RIM = {"head": 1100, "body": 800, "armL": 420, "armR": 420, "legL": 160, "legR": 160}
edge_rng = np.random.default_rng(700)


def outline(C, a, f, dx, dy, count, box):
    """Roots just inside the outline, combed half along the coat and half straight out."""
    x0, y0, x1, y1 = box
    d = nd.distance_transform_edt(a > 0.5)
    p = f * (d > 1) * (d < 9)
    p[:y0 + 4], p[y1 - 4:], p[:, :x0 + 4], p[:, x1 - 4:] = 0, 0, 0, 0
    cum = np.cumsum(p.ravel())
    at = np.searchsorted(cum, (np.arange(count) + edge_rng.random(count)) / count * cum[-1])
    py, px = np.unravel_index(at, p.shape)
    s = blur(a, 6)
    ox, oy = -cv2.Sobel(s, cv2.CV_32F, 1, 0)[py, px], -cv2.Sobel(s, cv2.CV_32F, 0, 1)[py, px]
    r = np.hypot(ox, oy) + 1e-6
    ang = np.arctan2(dy[py, px] + 0.9 * oy / r, dx[py, px] + 0.9 * ox / r) + edge_rng.normal(0, 0.28, count)
    return px, py, ang, 14 + 16 * edge_rng.random(count)


blob, spans = [], {}
for k, count in COUNT.items():
    C, a, (x0, y0, x1, y1) = layers[k]
    f, vol, (dx, dy) = aux[k]
    dist = nd.distance_transform_edt(a > 0.5)
    rim = np.exp(-((dist - 7) / 9.0) ** 2)
    p = f * (a > 0.75) * (0.55 + 1.9 * rim)
    p[:y0 + 4], p[y1 - 4:], p[:, :x0 + 4], p[:, x1 - 4:] = 0, 0, 0, 0
    # Stratified picks: one candidate cell at a time keeps the coat even.
    cum = np.cumsum(p.ravel())
    at = np.searchsorted(cum, (np.arange(count) + rng.random(count)) / count * cum[-1])
    py, px = np.unravel_index(at, p.shape)
    if k in ("armL", "armR"):
        # Both hands share these strands: skip any that would cross a paw.
        P, PA, _ = layers["palm" + k[-1]]
        keep = (P[py, px, 2] > P[py, px, 1] + 6) & (PA[py, px] > 0.7)
        py, px = py[keep], px[keep]
    ang = np.arctan2(dy[py, px], dx[py, px]) + rng.normal(0, 0.16, len(px))
    ln = (15 + 17 * rng.random(len(px))) * (1 + 0.28 * rim[py, px])
    if k == "head":
        ln *= np.where((np.abs(px - 514) < 100) & (py > 400) & (py < 500), 0.6, 1)
    edges = [outline(C, a, f, dx, dy, RIM[k], (x0, y0, x1, y1))]
    if k in ("armL", "armR"):
        # The raised arm has an outline of its own. Its hairs stay off the resting paw.
        ex, ey, ea, el = outline(P, PA, np.maximum(smooth(furry(P, PA), 0.6, 0.9), sleeve(k == "armR")), dx, dy, RIM[k], (x0, y0, x1, y1))
        keep = (f[ey, ex] > 0.5) | (a[ey, ex] < 0.1)
        edges.append((ex[keep], ey[keep], ea[keep], el[keep]))
    px, py, ang, ln = (np.concatenate(q) for q in zip((px, py, ang, ln), *edges))
    # Paint from the back to the front: lower fur tucks under the fur above.
    o = np.argsort(-(py + rng.normal(0, 9, len(px))))
    q = np.stack([px * 32, py * 32, (ang % (2 * np.pi)) / (2 * np.pi) * 65535, ln * 512,
                  rng.random(len(px)) * 65535], 1)[o].astype("<u2")
    spans[k] = [sum(map(len, blob)), len(q)]
    blob.append(q)
np.concatenate(blob).tofile(os.path.join(OUT, "fur.bin"))
json.dump({"size": [W, H], "layers": {k: {"at": rects[k], "from": list(layers[k][2])} for k in order},
           "fur": spans}, open(os.path.join(ROOT, "..", "src", "monster", "rig.json"), "w"), indent=1)
print("atlas", W, H, {f: os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)})

print("wool")
# Nobody drew his back, so it is laid with the same tufts, combed down, and then
# overlapped with itself to repeat without a seam.
r = np.random.default_rng(692)
TILE, LAP = 512, 80
at = np.s_[180:180 + TILE + LAP, 180:180 + TILE + LAP]
hole = np.zeros((N, N), np.float32)
hole[at] = 1
wx = 0.35 * np.sin(XX / 47 + 1.3 * np.sin(YY / 61))
wy = 1 / np.hypot(wx, 1)
patchy = blur(r.standard_normal((N, N)).astype(np.float32), 15)
low = np.array([178, 151, 200], np.float32) + (patchy / patchy.std() * 6)[..., None]
R = thatch(np.broadcast_to(low, (N, N, 3)).astype(np.float32), hole, coat, wx * wy, wy, low, 692, 74, 18, 1.05)[at]
k = smooth(np.arange(LAP, dtype=np.float32), 0, LAP - 1)
for _ in range(2):
    R[:LAP] = R[:LAP] * k[:, None, None] + R[TILE:] * (1 - k[:, None, None])
    R = R[:TILE].transpose(1, 0, 2)
Image.fromarray(np.clip(R + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "wool.webp"), quality=86, method=6)

if DEBUG:
    A = atlas[..., 3:] / 255
    cv2.imwrite(os.path.join(DEBUG, "atlas.png"), (atlas[..., :3] * A + np.array([40, 58, 96]) * (1 - A))[..., ::-1].clip(0, 255).astype(np.uint8))
    cv2.imwrite(os.path.join(DEBUG, "aux.png"), auxmap[..., ::-1].clip(0, 255).astype(np.uint8))
