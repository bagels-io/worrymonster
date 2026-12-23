"""His body as smooth shapes, and every strand of his fur. Writes one .npz that scene.py loads.

  python shape.py <out.npz> [strands, in thousands]

Units: he sits 2.2 tall, on z = 0, facing -y. Needs NumPy, SciPy and scikit-image.
"""
import sys
import numpy as np
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

rng = np.random.default_rng(7)
out, total = sys.argv[1], int(float(sys.argv[2]) * 1000) if len(sys.argv) > 2 else 300_000


def ell(c, r, tilt=0.0):
    """An ellipsoid, tilted about y. Roughly a distance: good enough to blend and to walk along."""
    c, r = np.array(c), np.array(r)
    s, k = np.sin(tilt), np.cos(tilt)

    def f(p):
        q = p - c
        q = np.stack([k * q[..., 0] + s * q[..., 2], q[..., 1], -s * q[..., 0] + k * q[..., 2]], -1)
        a, b = np.linalg.norm(q / r, axis=-1), np.linalg.norm(q / r**2, axis=-1)
        return a * (a - 1) / np.maximum(b, 1e-6)

    return f


def cap(a, b, ra, rb):
    a, b = np.array(a, float), np.array(b, float)

    def f(p):
        d = b - a
        t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
        return np.linalg.norm(p - (a + t[..., None] * d), axis=-1) - (ra + (rb - ra) * t)

    return f


def union(k, *fs):
    def f(p):
        v = fs[0](p)
        for g in fs[1:]:
            w = g(p)
            h = np.clip(0.5 + 0.5 * (w - v) / k, 0, 1)
            v = w * (1 - h) + v * h - k * h * (1 - h)
        return v

    return f


def grad(f, p, e=1e-3):
    g = np.stack([f(p + e * d) - f(p - e * d) for d in np.eye(3)], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)


def mesh(f, lo, hi, step=0.022):
    ax = [np.arange(a, b, step) for a, b in zip(lo, hi)]
    v = f(np.stack(np.meshgrid(*ax, indexing="ij"), -1))
    verts, faces, _, _ = marching_cubes(v, 0, spacing=(step,) * 3)
    return verts + np.array(lo), faces[:, ::-1]


# Where things are, shared with scene.py.
EYES = [(-0.275, -0.515, 1.50), (0.275, -0.515, 1.50)]
EYE_R = 0.118
SEAM = lambda x: 1.235 + 0.75 * x**2  # the line of his smile
MOUTH = 0.34  # half its width

body = union(
    0.16,
    ell((0, 0.02, 0.62), (0.70, 0.60, 0.68)),
    ell((0, -0.06, 0.46), (0.74, 0.62, 0.46)),
    cap((-0.38, -0.25, 0.26), (-0.50, -0.66, 0.24), 0.27, 0.215),
    cap((0.38, -0.25, 0.26), (0.50, -0.66, 0.24), 0.27, 0.215),
    ell((0, 0.62, 0.30), (0.16, 0.16, 0.15)),
)
head = union(
    0.12,
    ell((0, 0, 1.45), (0.67, 0.58, 0.55)),
    ell((-0.33, -0.16, 1.30), (0.36, 0.40, 0.31)),
    ell((0.33, -0.16, 1.30), (0.36, 0.40, 0.31)),
    ell((0, -0.32, 1.33), (0.33, 0.30, 0.20)),
)
ears = [ell((s * 0.83, 0.02, 1.53), (0.27, 0.075, 0.155), -s * 0.10) for s in (-1, 1)]
headears = union(0.06, head, *ears)
# Arms hang from the shoulder, straight down; scene.py poses them.
arm = union(0.08, cap((0, 0, 0), (0, 0, -0.30), 0.215, 0.185), cap((0, 0, -0.25), (0, 0, -0.42), 0.185, 0.135))

boxes = {
    "body": (body, (-1.0, -1.1, -0.05), (1.0, 1.0, 1.5)),
    "head": (headears, (-1.25, -0.85, 0.8), (1.25, 0.8, 2.2)),
    "arm": (arm, (-0.35, -0.35, -0.8), (0.35, 0.35, 0.35)),
}


def noise(p, freq, seed):
    """Smooth 3D vector noise, from a few random waves."""
    r = np.random.default_rng(seed)
    k = r.normal(size=(9, 3)) * freq
    a = r.normal(size=(9, 3)) / 3
    return np.sin(p @ k.T + r.uniform(0, 6.28, 9)) @ a


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def groom(name, f, verts, faces, n):
    a, b, c = (verts[faces[:, i]] for i in range(3))
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = rng.choice(len(faces), n, p=area / area.sum())
    u, w = rng.random((2, n))
    u, w = np.where(u + w > 1, 1 - u, u), np.where(u + w > 1, 1 - w, w)
    root = a[pick] + (b - a)[pick] * u[:, None] + (c - a)[pick] * w[:, None]
    nrm = grad(f, root)
    x, y, z = root.T
    keep = np.ones(n, bool)
    length = np.full(n, 0.215)
    flow = np.tile([0.0, 0.0, -1.0], (n, 1))
    tint = np.zeros(n)  # 0 lavender, 1 cream, 2 blush, 3 deep violet
    lift = np.full(n, 0.55)
    if name == "body":
        keep &= z > 0.015
        belly = smooth(0.05, -0.05, (x / 0.44) ** 2 + ((z - 0.66) / 0.47) ** 2 - 1 + 0.1 * noise(root, 9, 3)[:, 0])
        belly *= y < -0.1
        # The soles are felt, not fur.
        for s in (-1, 1):
            d = np.hypot((x - s * 0.505) / 0.168, (z - 0.24) / 0.18)
            sole = (d < 1) & (y < -0.72)
            keep &= ~sole
            near = (np.hypot(x - s * 0.505, z - 0.235) < 0.3) & (y < -0.55)
            length = np.where(near, 0.10, length)
        tint = np.where(rng.random(n) < belly, 1.0, 0.0)
        flow[:, 0] += 0.5 * x
        length *= 1 + 0.12 * belly
    if name == "head":
        d = root - np.array([0, -0.5, 1.42])
        flow = np.stack([d[:, 0] * 1.5, np.full(n, 0.12), d[:, 2] * 0.9 - 0.42], -1)
        crown = smooth(1.62, 1.86, z)
        flow = flow * (1 - crown[:, None]) + crown[:, None] * np.stack([x * 1.2, 0.2 - y * 0.3, np.full(n, 0.35)], -1)
        length = 0.175 + 0.07 * smooth(0.35, 0.6, np.abs(x)) + 0.035 * smooth(1.25, 1.0, z)
        front = y < -0.2
        for e in EYES:
            r = np.linalg.norm(root - np.array(e), axis=1)
            keep &= ~((r < EYE_R * 1.16) & front)
            k = smooth(EYE_R * 1.0, EYE_R * 2.0, r)
            length = np.where(front, np.minimum(length, 0.030 + 0.16 * k), length)
            away = root - np.array(e)
            flow = np.where((front & (r < 0.24))[:, None], flow * k[:, None] + (1 - k[:, None]) * away * 4, flow)
        # Short on the muzzle, so his smile shows.
        m = np.hypot(x / 0.42, (z - 1.33) / 0.20)
        muzzle = smooth(1.5, 0.75, m) * front
        length = length * (1 - muzzle) + 0.036 * muzzle
        lip = np.abs(z - SEAM(x))
        inside = (np.abs(x) < MOUTH) & front
        keep &= ~(inside & (lip < 0.012))
        up = np.where(z > SEAM(x), 1.0, -1.0)
        k = smooth(0.12, 0.02, lip) * inside
        flow = flow * (1 - k[:, None]) + k[:, None] * np.stack([x, 0 * x, up * 0.9], -1)
        lift = 0.5 - 0.25 * muzzle
        for s in (-1, 1):
            ear = smooth(0.62, 0.72, s * x)
            flow = np.where(ear[:, None] > 0.5, np.stack([np.full(n, s * 1.0), 0 * x, (z - 1.53) * 3 - 0.25], -1), flow)
            inner = (((s * x - 0.83) / 0.185) ** 2 + ((z - 1.525) / 0.088) ** 2 < 1) & (y < 0.0)
            keep &= ~inner
            length = np.where(ear > 0.5, 0.135, length)
            cheek = np.hypot(s * x - 0.45, z - 1.32)
            tint = np.where(front & (rng.random(n) < 0.62 * smooth(0.17, 0.03, cheek)), 2.0, tint)
        nose = np.hypot(x / 0.085, (z - 1.415) / 0.035) < 1
        keep &= ~(nose & front)
        keep &= z > 0.93
    if name == "arm":
        keep &= z > -0.52
        length = 0.19 - 0.08 * smooth(-0.35, -0.55, z)
        flow = np.tile([0.0, 0.0, -1.0], (n, 1))
    root, nrm, length, flow, tint, lift = (v[keep] for v in (root, nrm, length, flow, tint, lift))
    n = len(root)
    flow = flow + 0.55 * noise(root, 5, 11) + 0.25 * noise(root, 17, 12)
    flow -= nrm * np.sum(flow * nrm, 1, keepdims=True)
    flow /= np.maximum(np.linalg.norm(flow, axis=1, keepdims=True), 1e-6)
    fuzzy = rng.normal(size=(n, 3))
    length = length * rng.uniform(0.72, 1.12, n) * (1 + 0.22 * noise(root, 8, 21)[:, 0])
    length = np.maximum(length, 0.018)
    steps = 7
    pts = np.empty((n, steps, 3))
    pts[:, 0] = root - nrm * 0.006
    seg = length[:, None] / (steps - 1)
    for i in range(1, steps):
        t = i / (steps - 1)
        d = nrm * (lift * (1.25 - 1.05 * t))[:, None] + flow * (0.35 + 0.75 * t) + fuzzy * 0.10 * (0.4 + t)
        d[:, 2] -= 0.28 * t
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        pts[:, i] = pts[:, i - 1] + d * seg
    # Tufts: strands lean towards the nearest guide, more so at the tip. Small tufts sit inside big ones.
    loose = rng.random(n) < 0.09  # a few go their own way
    for per, amount in ((30, 0.74), (220, 0.42)):
        g = rng.choice(n, max(n // per, 1), replace=False)
        _, j = cKDTree(root[g]).query(root)
        same = length / np.maximum(length[g][j], 1e-6)
        t = np.linspace(0, 1, steps)
        w = amount * t**1.4 * rng.uniform(0.35, 1.0, (n, 1)) * np.where(loose, 0.15, 1.0)[:, None]
        target = pts[g][j] - root[g][j][:, None] + (root[g][j] + (root - root[g][j]) * 0.15)[:, None]
        w = w * np.clip(1.6 - np.abs(np.log(same)), 0, 1)[:, None]
        pts = pts * (1 - w[..., None]) + target * w[..., None]
    shade = np.clip(0.5 + 0.32 * noise(root, 6, 31)[:, 0] + rng.normal(0, 0.22, n), 0, 1)
    if name == "body":
        tint = np.where((tint == 0), 3.0, tint)
    if name == "arm":
        tint[:] = 3.0
    return pts.astype("f4"), tint.astype("f4"), shade.astype("f4")


data = {}
share = {"body": 0.40, "head": 0.48, "arm": 0.12}
for name, (f, lo, hi) in boxes.items():
    v, t = mesh(f, lo, hi)
    pts, tint, shade = groom(name, f, v, t, int(total * share[name]))
    data |= {f"{name}_v": v.astype("f4"), f"{name}_f": t.astype("i4")}
    data |= {f"{name}_hair": pts, f"{name}_tint": tint, f"{name}_shade": shade}
    print(name, len(v), "corners", len(pts), "strands")
# Points of his face that things have to sit on: a table of the front's y for x and z.
gx, gz = np.meshgrid(np.linspace(-0.7, 0.7, 141), np.linspace(0.9, 2.05, 116), indexing="ij")
gy = np.full(gx.shape, -1.2)
for _ in range(60):
    gy += np.clip(head(np.stack([gx, gy, gz], -1)), -0.1, 0.1) * 0.8
data["face_y"] = gy.astype("f4")
belly_x, belly_z = np.meshgrid(np.linspace(-0.9, 0.9, 91), np.linspace(0, 1.4, 71), indexing="ij")
by = np.full(belly_x.shape, -1.4)
for _ in range(60):
    by += np.clip(body(np.stack([belly_x, by, belly_z], -1)), -0.1, 0.1) * 0.8
data["belly_y"] = by.astype("f4")
np.savez(out, **data)
