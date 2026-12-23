"""Cut the logo into the pieces that move: letters, hat, horns, moon and stars.

What each piece was hiding is filled in behind it: plain felt under the letters, and
the top of the "o" and the first "r" under the hat. Works from art/logo.png and writes
public/img/logo-felt.webp (what stays still), public/img/logo-parts.webp (the pieces,
packed together) and src/components/logo-parts.json (where each one goes).

    python art/logo.py   (needs numpy, opencv and pillow)
"""
import json

import cv2
import numpy as np
from PIL import Image

logo = np.asarray(Image.open("art/logo.png").convert("RGBA")).astype(np.float32)
H, W = logo.shape[:2]
r, g, b, alpha = np.moveaxis(logo, 2, 0)
yy, xx = np.mgrid[0:H, 0:W]
disc = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * n + 1, 2 * n + 1))
grow = lambda m, n: cv2.dilate(m.astype(np.uint8), disc(n)).astype(bool)
soft = lambda m, s: cv2.GaussianBlur(m.astype(np.float32), (0, 0), s)


def blobs(mask, least):
    n, label, stats, middle = cv2.connectedComponentsWithStats(mask.astype(np.uint8), connectivity=4)
    return [(label == i, middle[i]) for i in range(1, n) if stats[i, 4] >= least]


def shares(masks):
    """Which of the masks each pixel is nearest to."""
    return np.argmin([cv2.distanceTransform((~m).astype(np.uint8), cv2.DIST_L2, 5) for m in masks], 0)


# --- The lettering: everything warm and bright on the purple felt.
warm = (r - b > -2) & (r + g > 230) & (alpha > 200)
# The horns touch the M, but are pink where it is gold.
pink = cv2.GaussianBlur(g - b, (0, 0), 1.5) < 62
warm_m = (xx > 650) & (xx < 890) & (yy < 268)
horn_l = warm & warm_m & pink & (xx < 702)
horn_r = warm & warm_m & pink & (xx > 838)
tidy = lambda m: max((c for c, _ in blobs(cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, disc(2)), 50)), key=np.sum)
horn_l, horn_r = tidy(horn_l), tidy(horn_r)
warm &= ~(grow(horn_l, 2) | grow(horn_r, 2))
opened = cv2.morphologyEx(warm.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3)))
found = [(m, c) for m, c in blobs(opened, 5000)]
hat = next(m for m, c in found if c[1] < 280 and c[0] < 450)
letters = [m for m, c in sorted(found, key=lambda f: f[1][0]) if m is not hat]
assert len(letters) == 12, len(letters)
# Stitches and creases leave pinholes.
letters = [cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_CLOSE, disc(3)).astype(bool) for m in letters]

# --- The sky: whatever floats free of the lettering, with its glow.
solid = blobs(alpha > 120, 20)
body = np.any([m for m, _ in solid if m.sum() > 6000], 0)
sky = sorted((f for f in solid if f[0].sum() <= 6000 and not (grow(body, 3) & f[0]).any()), key=lambda f: f[1][0])
moon = max((m for m, _ in sky), key=np.sum)
sky = [m for m, _ in sky]

pieces = []  # name, RGBA over the whole logo


def piece(name, mask, picture=logo):
    out = picture.copy()
    out[..., 3] = picture[..., 3] * np.clip(mask, 0, 1)
    pieces.append((name, out))


clear = 1 - np.clip(soft(grow(body, 2), 1.5), 0, 1)
near = shares(sky)
for i, m in enumerate(sky):
    # The glow fades into a haze too faint to see, which runs on to the edges.
    reach = 36 if m is moon else 18
    piece("moon" if m is moon else "star", clear * soft((near == i) & grow(m, reach), reach / 6))

# --- Under the hat: the "o" is the same upside down, and there is another "r" to copy.
under = grow(hat, 16)
art = logo.copy()


def patch(i, source, matrix, under=under):
    moved = cv2.warpAffine(source[1], matrix, (W, H), flags=cv2.INTER_CUBIC)
    shape = cv2.warpAffine(source[0].astype(np.uint8), matrix, (W, H)).astype(bool)
    fill = shape & under
    blend = soft(under, 3)[..., None] * shape[..., None]
    art[..., :3] = art[..., :3] * (1 - blend) + moved[..., :3] * blend
    letters[i] = (letters[i] & ~under) | fill


o, r1, r2 = 1, 2, 3
ys, xs = np.nonzero(letters[o])
cx, cy = (xs.min() + xs.max()) / 2, ys.max() - 66
patch(o, (letters[o].copy(), logo), np.float32([[-1, 0, 2 * cx], [0, -1, 2 * cy]]))
foot = lambda m: np.array([np.nonzero(m)[1][np.nonzero(m)[0] > np.nonzero(m)[0].max() - 40].mean(), np.nonzero(m)[0].max()])
dx, dy = foot(letters[r1]) - foot(letters[r2])
first_r = letters[r1]
patch(r1, (letters[r2].copy(), logo), np.float32([[1, 0, dx], [0, 1, dy]]), grow(first_r, 9))

# --- What is left: the felt, whole again.
every = np.any(letters, 0)
taken = grow(every | first_r, 6) | grow(hat, 14) | grow(horn_l, 4) | grow(horn_r, 4)
shape = (logo[..., 3] / 255) * grow(body, 3)
gone = grow(hat, 5) | grow(horn_l, 3) | grow(horn_r, 3)
edge = soft(grow(letters[o], 15) | grow(letters[r1], 15) | grow(letters[0], 15) | grow(letters[r2], 14), 1)
edge = np.where(xx > 600, soft(grow(letters[5], 13), 1), edge)
shape = np.where(gone, edge, shape)
felt = (b - g > 8) & (alpha > 250) & ~taken & (r + g + b > 150) & (r + g + b < 330)
weight = soft(felt, 14)[..., None] + 1e-4
plain = np.median(logo[felt][:, :3], 0)
smooth = (cv2.GaussianBlur(logo[..., :3] * felt[..., None], (0, 0), 14) + plain * 1e-4) / weight
grain = cv2.GaussianBlur(np.random.default_rng(1).normal(0, 1, (H, W)), (0, 0), 1.1)
smooth = smooth * 0.6 + plain * 0.4 + (grain / grain.std() * 4)[..., None]
cover = soft(taken, 1.5)[..., None]
base = np.dstack([logo[..., :3] * (1 - cover) + smooth * cover, shape * 255])


# --- The letters, each with the sliver of shadow around it.
whose = shares(letters)
# Beside the hat and horns that sliver is felt, not the piece that was there.
beside = grow(hat, 16) | grow(first_r, 3) | grow(horn_l, 5) | grow(horn_r, 5)
bare = soft(beside & ~grow(every, 1), 0.8)[..., None]
art[..., :3] = art[..., :3] * (1 - bare) + smooth * bare
art[..., 3] = shape * 255
for i, m in enumerate(letters):
    piece("letter", soft(grow(m, 4) & (whose == i), 1), art)
for name, m in (("horn-left", horn_l), ("horn-right", horn_r)):
    piece(name, soft(m, 0.8))
# The hat carries its own shadow, which only falls on the lettering.
brim = soft(grow(hat, 2), 0.8)
shadow = np.roll(soft(hat, 5), 7, 0) * 0.55 * shape * (1 - brim)
a = brim * logo[..., 3] / 255 + shadow
tint = logo[..., :3] * brim[..., None] + np.array([38, 22, 40]) * shadow[..., None]
piece("hat", np.ones((H, W)), np.dstack([tint / np.maximum(a, 1e-3)[..., None], a * 255]))


def save(picture, name):
    Image.fromarray(np.clip(picture + 0.5, 0, 255).astype(np.uint8)).save(f"public/img/{name}.webp", quality=90, method=6)


save(base, "logo-felt")

# --- Pack them in rows, tallest first.
boxes = []
for name, p in pieces:
    ys, xs = np.nonzero(p[..., 3] > 1.5)
    x, y = xs.min() - 1, ys.min() - 1
    boxes.append([name, p, int(x), int(y), int(xs.max() + 2 - x), int(ys.max() + 2 - y)])
SHEET, GAP = 1024, 4
u = v = row = 0
spots = {}
for i in sorted(range(len(boxes)), key=lambda i: -boxes[i][5]):
    w, h = boxes[i][4:]
    if u + w > SHEET:
        u, v, row = 0, v + row + GAP, 0
    spots[i] = (u, v)
    u, row = u + w + GAP, max(row, h)
sheet = np.zeros((v + row, SHEET, 4), np.float32)
parts = []
for i, (name, p, x, y, w, h) in enumerate(boxes):
    u, v = spots[i]
    sheet[v : v + h, u : u + w] = p[y : y + h, x : x + w]
    parts.append(dict(kind=name, x=x, y=y, w=w, h=h, u=u, v=v))
save(sheet, "logo-parts")
with open("src/components/logo-parts.json", "w") as f:
    json.dump(dict(width=W, height=H, sheet=[SHEET, sheet.shape[0]], parts=parts), f, indent=2)
    f.write("\n")

# Put back together at rest, it should be the logo again.
back = np.zeros((H, W, 3)) + (40, 40, 90)
whole = back.copy()
for p in [base] + [p for _, p in pieces]:
    a = p[..., 3:] / 255
    back = back * (1 - a) + p[..., :3] * a
whole = whole * (1 - logo[..., 3:] / 255) + logo[..., :3] * logo[..., 3:] / 255
off = np.abs(back - whole).max(2)
print(len(parts), "pieces; mean difference", off.mean().round(3), "pixels off by over 24:", int((off > 24).sum()))
