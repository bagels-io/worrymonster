"""The film-quality mockup of him: his 3D model, his room, his moves, and the camera. Run by Blender 5:

  blender -b --factory-startup --python scene.py -- <shape.npz> <assets folder> <out folder> [options]

  --stage 1920        width and height of the whole picture
  --samples 48        light paths per pixel
  --patch             only the part around him, as the page lays it over the still room
  sleep:0 eat:3.5 ... moments to draw, as clip:frame (see poses.py)
  --save <file>       also save the .blend, for opening by hand or taking to Unreal

Pictures come out as linear EXR with the passes finish.py needs to clean them up.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from poses import PATCH, pose  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1 :]
S, ASSETS, OUT = np.load(args[0]), args[1], args[2]


def opt(name, default):
    return args[args.index(name) + 1] if name in args else default


STAGE, SAMPLES = int(opt("--stage", 1920)), int(opt("--samples", 48))
MOMENTS = [a for a in args[3:] if ":" in a]
R = np.random.default_rng(3)
scene = bpy.context.scene
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)


# ---------------------------------------------------------------- materials


def srgb(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


def material(name, color="#888888", rough=0.6, bump=0.0, scale=60.0, vary=0.0, **inputs):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(color)
    b.inputs["Roughness"].default_value = rough
    for k, v in inputs.items():
        b.inputs[k.replace("_", " ")].default_value = v
    if bump or vary:
        co = n.new("ShaderNodeTexCoord")
        t = n.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value, t.inputs["Detail"].default_value = scale, 6
        l.new(co.outputs["Object"], t.inputs["Vector"])
        if bump:
            u = n.new("ShaderNodeBump")
            u.inputs["Strength"].default_value, u.inputs["Distance"].default_value = bump, 0.02
            l.new(t.outputs["Fac"], u.inputs["Height"])
            l.new(u.outputs["Normal"], b.inputs["Normal"])
        if vary:
            h = n.new("ShaderNodeHueSaturation")
            h.inputs["Color"].default_value = srgb(color)
            r = n.new("ShaderNodeMapRange")
            r.inputs["From Min"].default_value, r.inputs["From Max"].default_value = 0.3, 0.7
            r.inputs["To Min"].default_value, r.inputs["To Max"].default_value = 1 - vary, 1 + vary
            l.new(t.outputs["Fac"], r.inputs["Value"])
            l.new(r.outputs["Result"], h.inputs["Value"])
            l.new(h.outputs["Color"], b.inputs["Base Color"])
    return m


def glow(name, color, strength):
    m = material(name, color)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Emission Color"].default_value = srgb(color)
    b.inputs["Emission Strength"].default_value = strength
    return m


def photo(name, folder, size, tint=None, amount=1.0, rough=None, coord="Object", turn=(0, 0, 0)):
    """A scanned surface from Poly Haven, wrapped from three sides."""
    m = material(name)
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    co, mp = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1 / size,) * 3
    mp.inputs["Rotation"].default_value = turn
    l.new(co.outputs[coord], mp.inputs["Vector"])

    mean = [1, 1, 1]

    def tex(file, data):
        t = n.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(os.path.join(ASSETS, folder, file))
        t.projection, t.projection_blend = "BOX", 0.2
        if not data and tint:
            # Even out the scan's own colour first, so that the tint is the colour it ends up.
            px = np.empty(len(t.image.pixels), "f4")
            t.image.pixels.foreach_get(px)
            mean[:] = (px.reshape(-1, 4)[::97, :3].mean(0) / 0.8).tolist()
        if data:
            t.image.colorspace_settings.name = "Non-Color"
        l.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t.outputs["Color"]

    c = tex("Diffuse.jpg", False)
    if tint:
        x = n.new("ShaderNodeMix")
        x.data_type, x.blend_type = "RGBA", "MULTIPLY"
        x.inputs["Factor"].default_value = amount
        l.new(c, x.inputs[6])
        x.clamp_result = False
        x.inputs[7].default_value = [a / b for a, b in zip(srgb(tint)[:3], mean)] + [1]
        c = x.outputs[2]
    l.new(c, b.inputs["Base Color"])
    if rough is None:
        l.new(tex("Rough.jpg", True), b.inputs["Roughness"])
    else:
        b.inputs["Roughness"].default_value = rough
    bump = n.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.35, 0.01
    l.new(c, bump.inputs["Height"])
    l.new(bump.outputs["Normal"], b.inputs["Normal"])
    return m


def fur(name):
    """Real hair shading: light goes into each strand, picks up its colour and comes out again."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.remove(n["Principled BSDF"])
    h = n.new("ShaderNodeBsdfHairPrincipled")
    h.parametrization = "COLOR"
    a = n.new("ShaderNodeAttribute")
    a.attribute_name = "tone"
    l.new(a.outputs["Color"], h.inputs["Color"])
    h.inputs["Roughness"].default_value = 0.42
    h.inputs["Radial Roughness"].default_value = 0.6
    h.inputs["Random Roughness"].default_value = 0.25
    l.new(h.outputs[0], n["Material Output"].inputs["Surface"])
    return m


FELT = dict(rough=0.95, bump=0.5, scale=45, vary=0.10, Sheen_Weight=0.6, Sheen_Roughness=0.4)
SKIN = material("under his fur", "#8d74ad", 0.9, vary=0.1, scale=9)
PEACH = material("felt", "#eeb08f", **FELT)
PINK = material("inner ear", "#d98d78", **FELT)
LID = material("eyelid", "#b195cc", **FELT)
FUR = fur("fur")
LINEN = photo("linen", "rough_linen", 0.35, "#f0d2a0", rough=0.9)
STRAP = photo("strap", "rough_linen", 0.22, "#cfa972", rough=0.9)
BRASS = material("brass", "#9a713e", 0.3, Metallic=1.0)
WHITE = material("eye white", "#f7f1ea", 0.08, Coat_Weight=1.0, Coat_Roughness=0.02, Subsurface_Weight=0.15)
TOOTH = material("tooth", "#fff6e2", 0.22, Subsurface_Weight=0.3, Subsurface_Scale=0.05)
GUM = material("mouth", "#5c1530", 0.35, bump=0.15, scale=18, Subsurface_Weight=0.2, Subsurface_Scale=0.05)
TONGUE = material("tongue", "#e0697c", 0.3, bump=0.35, scale=70, Subsurface_Weight=0.4, Subsurface_Scale=0.08)
LIP = material("lip", "#7d4a78", 0.5, bump=0.2, scale=50, Subsurface_Weight=0.2, Subsurface_Scale=0.04)
DARK = material("lash", "#2b1730", 0.7)
PAPER = material("paper", "#fbf0d6", 0.85, bump=0.08, scale=30, Subsurface_Weight=0.2, Subsurface_Scale=0.05)


def eye_material():
    m = material("iris", "#120a12", 0.05, Coat_Weight=1.0, Coat_Roughness=0.01)
    n, l = m.node_tree.nodes, m.node_tree.links
    co, ln = n.new("ShaderNodeTexCoord"), n.new("ShaderNodeVectorMath")
    ln.operation = "DOT_PRODUCT"
    nz = n.new("ShaderNodeVectorMath")
    nz.operation = "NORMALIZE"
    l.new(co.outputs["Object"], nz.inputs[0])
    l.new(nz.outputs[0], ln.inputs[0])
    ln.inputs[1].default_value = (0, -1, 0)
    r = n.new("ShaderNodeValToRGB")
    e = r.color_ramp.elements
    # From the edge of the white to the middle of the pupil.
    e[0].position, e[0].color = 0.55, srgb("#f7f1ea")
    e[1].position, e[1].color = 0.575, srgb("#1c0f1e")
    for p, c in ((0.62, "#3f2440"), (0.70, "#6a3f5e"), (0.735, "#2a1628"), (0.76, "#050305"), (1.0, "#020102")):
        x = e.new(p)
        x.color = srgb(c)
    l.new(ln.outputs["Value"], r.inputs[0])
    l.new(r.outputs[0], n["Principled BSDF"].inputs["Base Color"])
    return m


# ---------------------------------------------------------------- shapes


def add(name, data, mat=None, parent=None, at=None, turn=None, size=None):
    o = bpy.data.objects.new(name, data)
    scene.collection.objects.link(o)
    if mat:
        data.materials.append(mat)
    if parent:
        o.parent = parent
    if at is not None:
        o.location = at
    if turn is not None:
        o.rotation_euler = turn
    if size is not None:
        o.scale = size if hasattr(size, "__len__") else (size,) * 3
    return o


def mesh(name, v, f, mat=None, smooth=True, **k):
    m = bpy.data.meshes.new(name)
    m.from_pydata(np.asarray(v).tolist(), [], np.asarray(f).tolist() if isinstance(f, np.ndarray) else f)
    if smooth:
        m.polygons.foreach_set("use_smooth", np.ones(len(m.polygons), bool))
    m.update()
    return add(name, m, mat, **k)


def lathe(name, prof, mat, seg=64, wave=None, **k):
    """Spin a list of (radius, height) round the upright axis."""
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    v = []
    for i, (r, z) in enumerate(prof):
        for t in a:
            dz, dr = wave(t, i / (len(prof) - 1)) if wave else (0, 0)
            v.append(((r + dr) * math.cos(t), (r + dr) * math.sin(t), z + dz))
    f = [
        (i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j)
        for i in range(len(prof) - 1)
        for j in range(seg)
    ]
    return mesh(name, v, f, mat, **k)


def ball(name, r, mat, seg=48, **k):
    t = np.linspace(-np.pi / 2, np.pi / 2, seg // 2)
    return lathe(name, [(r * math.cos(x), r * math.sin(x)) for x in t], mat, seg, **k)


def tube(name, pts, radius, mat, flat=None, loop=False, **k):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions, c.resolution_u = "3D", 6
    s = c.splines.new("NURBS")
    s.points.add(len(pts) - 1)
    s.order_u, s.use_endpoint_u, s.use_cyclic_u = 3, not loop, loop
    for i, p in enumerate(pts):
        s.points[i].co = (*p, 1)
        s.points[i].radius = radius[i] if hasattr(radius, "__len__") else 1
    c.bevel_depth = 1 if hasattr(radius, "__len__") else radius
    c.use_fill_caps, c.bevel_resolution = True, 5
    if flat:
        c.bevel_depth, c.extrude, c.bevel_resolution = flat[1], flat[0], 2
    return add(name, c, mat, **k)


def box(name, size, mat, bevel=0.02, **k):
    x, y, z = (s / 2 for s in size)
    v = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = mesh(name, v, f, mat, smooth=False, **k)
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments = bevel, 3
        o.data.polygons.foreach_set("use_smooth", np.ones(6, bool))
    return o


def blob(name, balls, mat, voxel=0.014, **k):
    """Balls and pads melted into one soft shape."""
    v, f = [], []
    seg = 24
    for c, r in balls:
        t = np.linspace(-np.pi / 2, np.pi / 2, 14)
        base = len(v)
        r = np.array(r if hasattr(r, "__len__") else (r,) * 3)
        for x in t:
            for a in np.linspace(0, 2 * np.pi, seg, endpoint=False):
                v.append(np.array(c) + r * (math.cos(x) * math.cos(a), math.cos(x) * math.sin(a), math.sin(x)))
        f += [
            (base + i * seg + j, base + i * seg + (j + 1) % seg, base + (i + 1) * seg + (j + 1) % seg, base + (i + 1) * seg + j)
            for i in range(13)
            for j in range(seg)
        ]
    o = mesh(name, v, f, mat, **k)
    m = o.modifiers.new("melt", "REMESH")
    m.mode, m.voxel_size, m.use_smooth_shade = "VOXEL", voxel, True
    s = o.modifiers.new("soften", "SMOOTH")
    s.factor, s.iterations = 0.5, 7
    return o


def strands(name, pts, color, root, tip, mat, **k):
    n, steps = pts.shape[:2]
    c = bpy.data.hair_curves.new(name)
    c.add_curves([steps] * n)
    c.position_data.foreach_set("vector", pts.reshape(-1).astype("f4"))
    r = root + (tip - root) * np.linspace(0, 1, steps) ** 1.5
    a = c.attributes.get("radius") or c.attributes.new("radius", "FLOAT", "POINT")
    a.data.foreach_set("value", np.tile(r, n).astype("f4"))
    a = c.attributes.new("tone", "FLOAT_COLOR", "POINT")
    a.data.foreach_set("color", color.reshape(-1).astype("f4"))
    return add(name, c, mat, **k)


def hair_color(tint, shade, steps):
    dark = np.array([srgb(c)[:3] for c in ("#9272c4", "#e2c08e", "#d9809f", "#8160b8")])
    light = np.array([srgb(c)[:3] for c in ("#cdb2f0", "#ffecc9", "#f5b0bf", "#b795e6")])
    i = tint.astype(int)
    c = dark[i] + (light[i] - dark[i]) * shade[:, None]
    t = np.linspace(0, 1, steps)[None, :, None]
    c = c[:, None] * (0.62 + 0.48 * t)
    return np.concatenate([np.clip(c, 0, 0.97), np.ones((*c.shape[:2], 1))], -1)


def fuzz(o, n, length, color, parent=None):
    """A short nap of loose fibres, which is what makes felt look like felt."""
    dg = bpy.context.evaluated_depsgraph_get()
    e = o.evaluated_get(dg)
    m = e.to_mesh()
    m.calc_loop_triangles()
    v = np.empty(len(m.vertices) * 3, "f4")
    m.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    t = np.empty(len(m.loop_triangles) * 3, "i4")
    m.loop_triangles.foreach_get("vertices", t)
    a, b, c = (v[t.reshape(-1, 3)[:, i]] for i in range(3))
    e.to_mesh_clear()
    nm = np.cross(b - a, c - a)
    area = np.linalg.norm(nm, axis=1)
    p = R.choice(len(area), n, p=area / area.sum())
    u, w = R.random((2, n, 1))
    u, w = np.where(u + w > 1, 1 - u, u), np.where(u + w > 1, 1 - w, w)
    root = a[p] + (b - a)[p] * u + (c - a)[p] * w
    nm = nm[p] / np.maximum(area[p], 1e-9)[:, None]
    pts = np.empty((n, 4, 3))
    pts[:, 0] = root
    d = nm * 0.5 + R.normal(size=(n, 3)) * 0.55
    for i in range(1, 4):
        d = d + R.normal(size=(n, 3)) * 0.4
        pts[:, i] = pts[:, i - 1] + d / np.linalg.norm(d, axis=1, keepdims=True) * length / 3 * R.uniform(0.4, 1.3, (n, 1))
    col = np.tile(np.array(srgb(color)), (n, 4, 1)) * np.array([1, 1, 1, 1])
    h = strands(o.name + " nap", pts, col, 0.0011, 0.0005, FUR, parent=o.parent)
    h.matrix_basis = o.matrix_basis.copy()
    return h


def empty(name, at=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, None)
    scene.collection.objects.link(o)
    o.location, o.parent = at, parent
    return o


# ---------------------------------------------------------------- him

EYES = [(-0.275, -0.515, 1.50), (0.275, -0.515, 1.50)]
EYE_R, MOUTH = 0.118, 0.34


def seam(x):
    return 1.235 + 0.75 * x**2


def face_y(x, z):
    """How far forward his face is at x, z."""
    g = S["face_y"]
    i = np.clip((np.asarray(x) + 0.7) / 0.01, 0, 139.99)
    j = np.clip((np.asarray(z) - 0.9) / 0.01, 0, 114.99)
    a, b = i.astype(int), j.astype(int)
    u, w = i - a, j - b
    return (g[a, b] * (1 - u) + g[a + 1, b] * u) * (1 - w) + (g[a, b + 1] * (1 - u) + g[a + 1, b + 1] * u) * w


him = empty("him")
torso = empty("torso", parent=him)
NECK = Vector((0, 0.05, 1.05))
neck = empty("neck", NECK, him)
skull = empty("skull", -NECK, neck)  # things on his head keep the coordinates of shape.py

mesh("body", S["body_v"], S["body_f"], SKIN, parent=torso)
strands("body fur", S["body_hair"], hair_color(S["body_tint"], S["body_shade"], 7), 0.0030, 0.0007, FUR, parent=torso)


def jaw_drop(p, root, jaw, smile):
    """Moves his face as his mouth opens: the lower lip and chin drop, the upper lip lifts a little."""
    x, y, z = root[..., 0], root[..., 1], root[..., 2]
    front = np.clip((-0.12 - y) / 0.2, 0, 1)
    gap = z - seam(x)
    wide = np.sqrt(np.clip(1 - (x / (MOUTH * 1.0)) ** 2, 0, 1))
    soft = np.exp(-((x / 0.42) ** 2) * 1.2)
    k = np.clip(np.abs(gap) / 0.18, 0, 1)
    w = wide * (1 - k) + soft * k  # exact at the lips, spread out further away
    low = -0.335 * jaw * w * np.exp(-np.maximum(-gap, 0) / 0.42)
    high = 0.045 * jaw * w * np.exp(-np.maximum(gap, 0) / 0.08)
    q = np.array(p, float)
    q[..., 2] += np.where(gap < 0, low, high) * front
    q[..., 1] += np.where(gap < 0, 0.10 * jaw * w, 0) * front
    side = np.exp(-(((np.abs(x) - 0.40) / 0.16) ** 2) - ((z - 1.33) / 0.14) ** 2) * front
    q[..., 2] += 0.045 * smile * side
    q[..., 1] -= 0.035 * smile * side
    q[..., 0] += 0.012 * smile * side * np.sign(x)
    return q


hv, hf = S["head_v"].astype(float), S["head_f"]
across = (np.sign(hv[hf][:, :, 2] - seam(hv[hf][:, :, 0])).min(1) != np.sign(hv[hf][:, :, 2] - seam(hv[hf][:, :, 0])).max(1))
mid = hv[hf].mean(1)
hf = hf[~(across & (np.abs(mid[:, 0]) < MOUTH * 1.02) & (mid[:, 1] < -0.2))]
head = mesh("head", hv, hf, SKIN, parent=skull)
HAIR = S["head_hair"].astype(float)
HROOT = np.repeat(HAIR[:, :1], HAIR.shape[1], 1)
head_fur = strands("head fur", HAIR, hair_color(S["head_tint"], S["head_shade"], 7), 0.0027, 0.0007, FUR, parent=skull)

# His mouth: a pocket that runs in from the edge of his lips, so it always meets them.
LN, LK = 40, 12
lx = np.concatenate([np.linspace(-MOUTH, MOUTH, LN), np.linspace(MOUTH, -MOUTH, LN)[1:-1]])
upper = np.arange(len(lx)) < LN
lip_rest = np.stack([lx, face_y(lx, seam(lx)) - 0.004, seam(lx) + np.where(upper, 1e-4, -1e-4)], -1)
n = len(lx)
pocket = mesh(
    "mouth",
    np.zeros((n * LK, 3)),
    [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(LK - 1) for j in range(n)]
    + [tuple((LK - 1) * n + j for j in range(n))],
    GUM,
    parent=skull,
)
lips = tube("lips", lip_rest.tolist(), 0.0125, LIP, loop=True, parent=skull)
tongue = blob("tongue", [((-0.05, 0, 0), (0.13, 0.19, 0.055)), ((0.05, 0, 0), (0.13, 0.19, 0.055))], TONGUE, 0.012, parent=skull)
teeth = []
for x, up in ((-0.185, 1), (0.185, 1), (-0.20, 0), (0.20, 0)):
    h = 0.075 if up else 0.07
    t = lathe("tooth", [(0.0, h), (0.010, h * 0.96), (0.020, h * 0.7), (0.029, h * 0.3), (0.031, 0), (0.026, -0.02)], TOOTH, 20, parent=skull)
    teeth.append((t, x, up))

ball_nose = [ball("nostril", 0.014, DARK, 16, parent=skull, size=(1.3, 0.6, 0.8)) for _ in (0, 1)]
for o, x in zip(ball_nose, (-0.035, 0.035)):
    o.location = (x, float(face_y(x, 1.418)) - 0.001, 1.418)
blob("nose", [((x, float(face_y(x, 1.42)) + 0.012, 1.42), (0.034, 0.026, 0.026)) for x in (-0.045, -0.015, 0.015, 0.045)], LID, 0.008, parent=skull)

IRIS = eye_material()
eyes, lids, unders = [], [], []
for x, y, z in EYES:
    y -= 0.012
    turn = 0.24 * np.sign(x)
    socket = empty("eye", (x, y, z), skull)
    socket.rotation_euler = (0, 0, turn)
    eyes.append(ball("eyeball", EYE_R, IRIS, 64, parent=socket))
    a = np.linspace(0, np.pi / 2, 14)
    prof = [(EYE_R * 1.075 * math.cos(t), EYE_R * 1.075 * math.sin(t)) for t in a]
    rim = [(EYE_R * 1.0, 0.0), (EYE_R * 1.045, -0.006)]
    for up, group in ((1, lids), (0, unders)):
        lid = lathe("eyelid", rim + prof, LID, 48, parent=socket)
        if up:
            t = np.linspace(np.pi * 1.08, np.pi * 1.92, 20)
            tube("lash", [(EYE_R * 1.085 * math.cos(q), EYE_R * 1.085 * math.sin(q), -0.004) for q in t], 0.0065, DARK, parent=lid)
        nap = fuzz(lid, 5000, 0.016, "#c3a9dd")
        nap.parent, nap.matrix_basis = lid, Matrix()
        group.append(lid)

for s in (-1, 1):
    horn = tube(
        "horn",
        [(s * 0.40, 0, 1.76), (s * 0.485, 0, 1.86), (s * 0.55, -0.01, 1.97), (s * 0.575, -0.02, 2.08), (s * 0.555, -0.03, 2.19), (s * 0.53, -0.035, 2.235)],
        [0.135, 0.128, 0.110, 0.090, 0.064, 0.030],
        PEACH,
        parent=skull,
    )
    fuzz(horn, 14000, 0.026, "#f3bd9f")
    inner = blob("inner ear", [((s * 0.83, -0.045, 1.525), (0.185, 0.035, 0.085)), ((s * 0.74, -0.05, 1.52), (0.09, 0.035, 0.06))], PINK, 0.012, parent=skull)
    fuzz(inner, 7000, 0.03, "#e6a28c")
    # The soles of his feet, with toes.
    f = Vector((s * 0.505, -0.845, 0.245))
    pads = [(f, (0.180, 0.055, 0.190))] + [
        (f + Vector((math.cos(q) * 0.135, -0.02, math.sin(q) * 0.15 + 0.03)), (0.052, 0.055, 0.056)) for q in (0.35, 1.12, 2.02, 2.79)
    ]
    foot = blob("sole", pads, PEACH, 0.013, parent=torso)
    fuzz(foot, 14000, 0.022, "#f3bd9f")

arms = []
for s in (-1, 1):
    a = empty("shoulder", (s * 0.56, -0.10, 1.00), him)
    mesh("arm", S["arm_v"], S["arm_f"], SKIN, parent=a)
    strands("arm fur", S["arm_hair"], hair_color(S["arm_tint"], S["arm_shade"], 7), 0.0030, 0.0007, FUR, parent=a)
    hand = blob(
        "paw",
        [((0, 0, -0.56), (0.128, 0.10, 0.115))]
        + [((x, -0.015, -0.675 + abs(x) * 0.32), (0.042, 0.047, 0.062)) for x in (-0.095, -0.032, 0.032, 0.095)]
        + [((-s * 0.13, -0.03, -0.56), (0.042, 0.042, 0.050))],
        PEACH,
        0.013,
        parent=a,
    )
    fuzz(hand, 12000, 0.022, "#f3bd9f")
    arms.append(a)

# Hat.
hat = empty("hat", (0.17, -0.08, 2.05), skull)
hat.rotation_euler = (0.0, 0.17, 0.2)
crown = [(0.262, 0.0), (0.262, 0.035), (0.252, 0.10), (0.228, 0.165), (0.185, 0.222), (0.125, 0.262), (0.06, 0.281), (0.0, 0.285)]
lathe("crown", crown, LINEN, 72, parent=hat)
brim = [(0.25, 0.012), (0.30, 0.002), (0.35, -0.022), (0.395, -0.055), (0.402, -0.062), (0.392, -0.066), (0.345, -0.036), (0.25, -0.004)]
lathe("brim", brim, LINEN, 96, lambda t, u: (0.017 * math.sin(3 * t + 0.6) * math.sin(math.pi * u), 0.012 * math.sin(2 * t) * math.sin(math.pi * u)), parent=hat)
lathe("band", [(0.262, 0.012), (0.272, 0.014), (0.271, 0.066), (0.260, 0.068)], STRAP, 72, parent=hat)
ball("button", 0.028, LINEN, 24, parent=hat, at=(0, 0, 0.287), size=(1, 1, 0.55))
for k in range(6):
    a = k * math.pi / 3 + 0.3
    tube("hat seam", [((r + 0.002) * math.cos(a), (r + 0.002) * math.sin(a), z + 0.002) for r, z in crown[2:]], 0.0042, STRAP, parent=hat)
for a in (-1.2, -1.75):
    o = ball("eyelet", 0.011, BRASS, 16, parent=hat, at=(0.243 * math.cos(a), 0.243 * math.sin(a), 0.14))

# Satchel.
bag = empty("satchel", (-0.60, -0.66, 0.60), torso)
bag.rotation_euler = (0.10, 0.10, -0.42)
box("bag", (0.38, 0.17, 0.30), LINEN, 0.05, parent=bag)
box("flap", (0.40, 0.05, 0.20), LINEN, 0.024, parent=bag, at=(0, -0.085, 0.075))
box("flap top", (0.40, 0.21, 0.04), LINEN, 0.019, parent=bag, at=(0, -0.006, 0.16))
box("tab", (0.07, 0.02, 0.13), STRAP, 0.009, parent=bag, at=(0, -0.118, -0.03))
ball("stud", 0.022, BRASS, 24, parent=bag, at=(0, -0.13, -0.005), size=(1, 0.5, 1))
tube("piping", [(-0.19, -0.112, 0.15), (-0.195, -0.112, 0.0), (-0.17, -0.112, -0.022), (0.17, -0.112, -0.022), (0.195, -0.112, 0.0), (0.19, -0.112, 0.15)], 0.006, STRAP, parent=bag)


def belly_y(x, z):
    i, j = int(np.clip((x + 0.9) / 0.02, 0, 90)), int(np.clip(z / 0.02, 0, 70))
    return float(S["belly_y"][i, j])


strap = []
for t in np.linspace(0, 1, 12):
    x, z = -0.47 + t * 1.02, 0.74 + t * 0.56 - 0.07 * math.sin(math.pi * t)
    strap.append((x, max(belly_y(x, z), -0.62) - 0.165, z))
o = tube("strap", strap, 1, STRAP, flat=(0.030, 0.006), parent=torso)
o.data.twist_mode = "Z_UP"

# The worry: a sheet of paper, crumpled.
g = 220
u = R.normal(size=(46, 3))
u /= np.linalg.norm(u, axis=1, keepdims=True)
a, b = np.meshgrid(np.linspace(0, 2 * np.pi, g, endpoint=False), np.linspace(-np.pi / 2, np.pi / 2, g // 2), indexing="ij")
d = np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)], -1)
far = R.uniform(0.76, 1.0, 46)
# Folds: flat faces that meet in sharp creases, a few big ones and then smaller ones.
r = 1.12
for i in range(20):
    size = 1.1 + 0.16 * i
    r = r - 0.16 / size * np.abs((d @ u[i] * size + far[i] * 40 + 0.35 * np.abs(d @ u[i + 20])) % 2 - 1)
v = (d * np.clip(r / r.mean() * 0.95, 0.6, 1.25)[..., None]).reshape(-1, 3)
f = [(i * (g // 2) + j, ((i + 1) % g) * (g // 2) + j, ((i + 1) % g) * (g // 2) + j + 1, i * (g // 2) + j + 1) for i in range(g) for j in range(g // 2 - 1)]
worry = mesh("worry", v, f, PAPER, smooth=False)


def set_pose(p):
    b = p["breath"]
    torso.scale = (1 + 0.012 * b, 1 + 0.028 * b, 1 + 0.012 * b - 0.03 * p["squash"])
    neck.location = NECK + Vector((0, -0.012 * b, 0.018 * b - 0.05 * p["squash"]))
    neck.rotation_euler = Euler((p["nod"], p["roll"], p["turn"]))
    him.rotation_euler = (0, p["sway"], 0)
    hat.rotation_euler = (p["hat"], 0.17 + 0.5 * p["hat"], 0.2)
    for s, a, k in ((-1, arms[0], "left"), (1, arms[1], "right")):
        out, fwd, twist = p[k]
        a.rotation_euler = Euler((-fwd, -s * out, s * twist), "XYZ")
        a.location = (s * 0.56, -0.10 - 0.015 * b, 1.00 + 0.014 * b - 0.03 * p["squash"])
    jaw, smile = max(p["jaw"], 0.012), p["smile"]
    v = jaw_drop(hv, hv, jaw, smile)
    head.data.vertices.foreach_set("co", v.reshape(-1).astype("f4"))
    head.data.update()
    head_fur.data.position_data.foreach_set("vector", jaw_drop(HAIR, HROOT, jaw, smile).reshape(-1).astype("f4"))
    head_fur.data.update_tag()
    rim = jaw_drop(lip_rest, lip_rest, jaw, smile)
    c = np.array([0, -0.12, rim[:, 2].mean()])
    rings = []
    for i in range(LK):
        t = i / (LK - 1)
        q = c + (rim - c) * np.array([1 - 0.35 * t**2, 1 - t, 1 - 0.45 * t**2])
        q[:, 0] *= 1 + 0.10 * math.sin(math.pi * t)
        q[:, 2] = c[2] + (q[:, 2] - c[2]) * (1 + 0.25 * math.sin(math.pi * t) * jaw)
        rings.append(q)
    pocket.data.vertices.foreach_set("co", np.concatenate(rings).reshape(-1).astype("f4"))
    pocket.data.update()
    for i, q in enumerate(rim):
        lips.data.splines[0].points[i].co = (*q, 1)
    low = rim[LN + (LN - 2) // 2]
    tongue.location = (0, low[1] + 0.20, low[2] + 0.022)
    tongue.rotation_euler = (0.16 - 0.25 * jaw, 0, 0)
    tongue.hide_render = jaw < 0.12
    for t, x, up in teeth:
        line = rim[:LN] if up else rim[LN:][::-1]
        at = np.array([np.interp(x, line[:, 0], line[:, i]) for i in range(3)])
        t.location = at + np.array([0, 0.014 if jaw > 0.1 else -0.006, 0.0])
        t.rotation_euler = (math.pi if up else 0, 0, 0)
        # With his mouth shut only one tooth shows.
        t.hide_render = jaw < 0.16 and not (up and x > 0)
        t.scale = (1, 1, 1) if jaw > 0.16 else (0.8, 0.8, 0.62)
    for i, (e, l, w) in enumerate(zip(eyes, lids, unders)):
        s = -1 if i == 0 else 1
        e.rotation_euler = (p["look"][1], 0, p["look"][0] - 0.24 * s * 0.75)
        shut = p["blink"]
        l.rotation_euler = (-1.02 + 1.46 * shut, 0.10 * s * (1 - shut), 0)
        w.rotation_euler = (math.pi + 0.92 - 0.58 * shut - 0.20 * smile * (1 - shut), 0, 0)
    q = p["worry"]
    worry.hide_render = q is None
    if q:
        worry.location, worry.scale, worry.rotation_euler = q[:3], (q[3],) * 3, (q[4], q[4] * 0.7, 0)


# ---------------------------------------------------------------- his room

WALL = 3.1


def floor_and_walls():
    planks = photo("floorboards", "wooden_floor_02", 3.6, "#8f6140", rough=0.38)
    mesh("floor", [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)], planks, smooth=False)
    paper = photo("wallpaper", "blue_plaster_wall", 2.2, "#2f5590", rough=0.85)
    # The wall is built round the window.
    x0, x1, z0, z1 = WX - WW, WX + WW, WZ - WH, WZ + WH
    for a, b, c, d in ((-9, x0, 0, 9), (x1, 9, 0, 9), (x0, x1, 0, z0), (x0, x1, z1, 9)):
        mesh("wall", [(a, WALL, c), (b, WALL, c), (b, WALL, d), (a, WALL, d)], [(0, 1, 2, 3)], paper, smooth=False)
    mesh("side wall", [(5.1, WALL, 0), (5.9, -9, 0), (5.9, -9, 9), (5.1, WALL, 9)], [(0, 1, 2, 3)], paper, smooth=False)
    white = material("painted wood", "#d9c3a5", 0.45, bump=0.1, scale=12, vary=0.05)
    box("skirting", (18, 0.06, 0.26), white, 0.015, at=(0, WALL - 0.03, 0.13))
    for x in (x0, x1, WX):
        box("frame", (0.13 if x != WX else 0.07, 0.16, 2 * WH + 0.1), white, 0.015, at=(x, WALL - 0.02, WZ))
    for z in (z0, z1, WZ + 0.1):
        box("frame", (2 * WW + 0.12, 0.15, 0.13 if z != WZ + 0.1 else 0.07), white, 0.015, at=(WX, WALL - 0.02, z))
    box("sill", (2 * WW + 0.5, 0.36, 0.08), white, 0.02, at=(WX, WALL - 0.14, z0 - 0.08))


WX, WZ, WW, WH = -1.45, 3.05, 0.92, 1.15
floor_and_walls()

# Outside: night sky, stars and a moon.
sky = bpy.data.materials.new("sky")
sky.use_nodes = True
sn, sl = sky.node_tree.nodes, sky.node_tree.links
em, co, gr, rp = (sn.new(k) for k in ("ShaderNodeEmission", "ShaderNodeTexCoord", "ShaderNodeSeparateXYZ", "ShaderNodeValToRGB"))
sl.new(co.outputs["Generated"], gr.inputs[0])
sl.new(gr.outputs[2], rp.inputs[0])
rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = srgb("#3d6da6"), srgb("#0c1c48")
rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = 0.25, 0.75
sl.new(rp.outputs[0], em.inputs[0])
em.inputs[1].default_value = 0.8
sl.new(em.outputs[0], sn["Material Output"].inputs[0])
mesh("sky", [(-9, 8, -1), (5, 8, -1), (5, 8, 8), (-9, 8, 8)], [(0, 1, 2, 3)], sky, smooth=False)
STAR = glow("star", "#dfe9ff", 2.2)
for _ in range(34):
    ball("star", R.uniform(0.014, 0.034), STAR, 8, at=(R.uniform(-5, 1), 7.8, R.uniform(1.8, 6.5)))
m = 40
a, b = np.radians(np.linspace(60, 300, m)), np.radians(np.linspace(106.1, 253.9, m))
ring = np.concatenate([np.stack([np.cos(a), np.sin(a)], 1), np.stack([0.75 + 0.901 * np.cos(b), 0.901 * np.sin(b)], 1)[::-1]])
v = np.stack([-0.36 * ring[:, 0], 0 * ring[:, 0], 0.36 * ring[:, 1]], 1)
mesh("moon", v, [(i, i + 1, 2 * m - 2 - i, 2 * m - 1 - i) for i in range(m - 1)], glow("moon", "#ffeec4", 5), smooth=False, at=(-1.75, 7.6, 4.35), turn=(0, 0.45, 0))
for i in range(9):
    ball("hill", 1.0, material("hill", "#0d1c33", 1), 24, at=(-7 + i * 1.4, 7.7, 0.6 + 0.35 * math.sin(i * 2.1)), size=(1.2, 0.1, 1.0))

# Curtains.
velvet = material("velvet", "#b9616f", 0.8, bump=0.25, scale=120, vary=0.08, Sheen_Weight=1.0, Sheen_Roughness=0.35)
velvet.node_tree.nodes["Principled BSDF"].inputs["Sheen Tint"].default_value = srgb("#ffb9b0")
for s in (-1, 1):
    U, V = np.meshgrid(np.linspace(0, 1, 160), np.linspace(0, 1, 60), indexing="ij")
    pinch = np.exp(-(((V - 0.60) / 0.17) ** 2))
    width = 0.80 - 0.42 * pinch - 0.04 * V
    x = WX + s * (WW + 0.30 - width * U + 0.10 * pinch)
    y = WALL - 0.24 - 0.065 * np.sin(U * 2 * np.pi * 6.5 + 0.7 * np.sin(V * 3)) * (0.55 + 0.45 * (1 - pinch)) - 0.05 * pinch
    z = WZ + WH + 0.24 - V * 3.15 + 0.015 * np.sin(U * 9)
    v = np.stack([x, y, z], -1).reshape(-1, 3)
    f = [(i * 60 + j, (i + 1) * 60 + j, (i + 1) * 60 + j + 1, i * 60 + j + 1) for i in range(159) for j in range(59)]
    mesh("curtain", v, f, velvet)
    z = WZ + WH + 0.24 - 0.60 * 3.15
    tube("tie", [(WX + s * (WW + 0.44 - t * 0.48), WALL - 0.24 - 0.14 * math.sin(math.pi * t), z - 0.06 * math.sin(math.pi * t)) for t in np.linspace(0, 1, 9)], 1, velvet, flat=(0.05, 0.012))
wood = photo("wood", "oak_wood_planks", 1.4, "#c08c5f", rough=0.5)
tube("rail", [(WX - 1.65, WALL - 0.24, WZ + WH + 0.27), (WX + 1.65, WALL - 0.24, WZ + WH + 0.27)], 0.04, wood)
for s in (-1, 1):
    ball("knob", 0.075, wood, 24, at=(WX + s * 1.68, WALL - 0.24, WZ + WH + 0.27))

# Fairy lights.
BULB = glow("bulb", "#ffc27a", 38)
WIRE = material("wire", "#3a2c22", 0.6)


def lights(pts, every=0.30):
    pts = np.array(pts, float)
    tube("wire", pts.tolist(), 0.008, WIRE)
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    for t in np.arange(every / 2, d[-1], every):
        at = [np.interp(t, d, pts[:, i]) for i in range(3)]
        at[2] -= 0.035
        at[1] -= 0.02
        ball("bulb", 0.026, BULB, 12, at=at, size=(1, 1, 1.4))


def swag(a, b, drop, n=14):
    return [np.array(a) + (np.array(b) - np.array(a)) * t - np.array([0, 0, drop * 4 * t * (1 - t)]) for t in np.linspace(0, 1, n)]


lights([(WX - 1.45, WALL - 0.36, WZ + 1.35 - t * 3.0 + 0.0) for t in np.linspace(1, 0, 14)] + [(WX - 1.45 + t * 2.9, WALL - 0.36, WZ + 1.42 - 0.12 * math.sin(3 * math.pi * t) ** 2) for t in np.linspace(0.05, 0.95, 16)] + [(WX + 1.45, WALL - 0.36, WZ + 1.35 - t * 3.0) for t in np.linspace(0, 1, 14)])
wave = []
for i in range(4):
    wave += swag((0.6 + i * 1.02, WALL - 0.06, 2.72), (0.6 + (i + 1) * 1.02, WALL - 0.06, 2.72), 0.32)[: 14 if i == 3 else -1]
lights(wave)
# Bunting.
flags = [material(f"flag {i}", c, 0.9, bump=0.2, scale=90) for i, c in enumerate(("#c05f72", "#3f5f94", "#e8d5b0"))]
line = swag((-4.4, WALL - 0.1, 5.25), (0.4, WALL - 0.1, 5.45), 0.42, 24) + swag((0.4, WALL - 0.1, 5.45), (4.6, WALL - 0.1, 5.3), 0.42, 24)[1:]
tube("string", line, 0.012, flags[2])
for i, (a, b) in enumerate(zip(line[:-1:2], line[1::2])):
    a, b = np.array(a), np.array(b)
    mesh("flag", [a, b + (b - a) * 0.6, (a + b) / 2 + (b - a) * 0.3 + np.array([0, -0.05, -0.42])], [(0, 1, 2)], flags[i % 3], smooth=False)
# Felt stars on the wall.
FOIL = material("foil star", "#d8bd8a", 0.45, Metallic=0.4)
for x, z, r in ((0.35, 4.2, 0.13), (1.3, 3.9, 0.09), (2.0, 4.5, 0.16), (3.1, 4.05, 0.12), (3.9, 4.6, 0.1), (0.25, 3.2, 0.08), (-3.4, 4.3, 0.14), (-4.1, 3.6, 0.1), (3.6, 3.35, 0.09), (1.5, 5.0, 0.07), (0.9, 5.05, 0.06), (0.9, 2.0, 0.07), (-3.7, 2.9, 0.08)):
    a = np.arange(8) * math.pi / 4 + math.pi / 2
    rr = np.where(np.arange(8) % 2 == 0, r, r * 0.26)
    mesh("wall star", [(q * math.cos(t), 0, q * math.sin(t)) for q, t in zip(rr, a)], [tuple(range(8))], FOIL, smooth=False, at=(x, WALL - 0.02, z))


def asset(name, at, turn=0.0, size=1.0, pick=None):
    """A scanned piece of furniture from Poly Haven, standing at a point."""
    old = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, name, f"{name}.gltf"))
    new = [o for o in bpy.data.objects if o not in old]
    if pick:
        for o in [o for o in new if o.type == "MESH" and not pick(o)]:
            new.remove(o)
            bpy.data.objects.remove(o)
    top = empty(name)
    for o in new:
        if o.parent is None:
            o.parent = top
    bpy.context.view_layer.update()
    c = np.array([o.matrix_world @ Vector(v) for o in new if o.type == "MESH" for v in o.bound_box])
    lo, hi = c.min(0), c.max(0)
    print(name, "size", (hi - lo).round(2), len([o for o in new if o.type == "MESH"]))
    mid = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]))
    top.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(size, 4) @ Matrix.Translation(-mid)
    return top


asset("wooden_bookshelf_worn", (-3.75, WALL - 0.45, 0), 0, 1.35)
asset("treasure_chest", (-3.1, 1.35, 0), 0.5, 1.15)
asset("painted_wooden_nightstand", (1.75, WALL - 0.55, 0), 0, 1.6)
asset("wooden_lantern_01", (1.75, WALL - 0.60, 0.99), 0.3, 1.7)
asset("wicker_basket_01", (2.75, -0.1, 0), -0.3, 2.4)
bpy.context.view_layer.update()

# Bed.
BX, BY = 3.62, WALL - 1.45
for y, h in ((WALL - 0.16, 1.75), (WALL - 2.95, 1.05)):
    box("bed end", (2.35, 0.10, h - 0.35), wood, 0.05, at=(BX, y, 0.30 + (h - 0.35) / 2))
    for s in (-1, 1):
        box("bed post", (0.13, 0.13, h), wood, 0.03, at=(BX + s * 1.17, y, h / 2))
        ball("bed knob", 0.10, wood, 24, at=(BX + s * 1.17, y, h + 0.07))
sheet = photo("sheet", "rough_linen", 0.8, "#fff2df", rough=0.95)
box("mattress", (2.2, 2.7, 0.42), sheet, 0.10, at=(BX, BY - 0.1, 0.62))
patches = [photo(f"patch {i}", "rough_linen", 0.5, c, rough=0.95) for i, c in enumerate(("#d98a9b", "#5f7fb8", "#f7ead0", "#8d79b5"))]
nx, ny = 9, 9
for i in range(nx):
    for j in range(ny):
        U, V = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 9), indexing="ij")
        x, y = (i + U) / nx, (j + V) / ny
        puff = 0.045 * (16 * U * (1 - U) * V * (1 - V)) ** 0.4
        s = (x - 0.5) * 3.1
        over = np.maximum(np.abs(s) - 1.12, 0)
        px = np.clip(s, -1.14, 1.14) + np.sign(s) * (puff * (over > 0) + 0.03 * np.sin(y * 21) * (over > 0))
        pz = 0.86 + puff * (over == 0) - over * 1.0 + 0.012 * np.sin(s * 5 + y * 8)
        v = np.stack([BX + px, WALL - 2.78 + y * 1.95, pz], -1).reshape(-1, 3)
        f = [(a * 9 + b, (a + 1) * 9 + b, (a + 1) * 9 + b + 1, a * 9 + b + 1) for a in range(8) for b in range(8)]
        mesh("quilt", v, f, patches[(i * 2 + j * 3 + (i * j) % 3) % 4])
g = 40
U, V = np.meshgrid(np.linspace(-1, 1, g), np.linspace(-1, 1, g), indexing="ij")
puff = ((1 - U**4) * (1 - V**4)) ** 0.5
for x, c, t in ((-0.52, "#f4e4cc", 0.10), (0.50, "#d98a9b", -0.12)):
    X, Z = 0.50 * U * (1 - 0.07 * (1 - V**2)), 0.33 * V * (1 - 0.09 * (1 - U**2))
    dent = 0.012 * np.sin(U * 9 + V * 4) * puff
    linen = photo("pillow", "rough_linen", 0.4, c, rough=0.95)
    for side in (-1, 1):
        v = np.stack([X, side * (0.15 * puff + dent), Z], -1).reshape(-1, 3)
        f = [(i * g + j, (i + 1) * g + j, (i + 1) * g + j + 1, i * g + j + 1) for i in range(g - 1) for j in range(g - 1)]
        mesh("pillow", v, f, linen, at=(BX + x, WALL - 0.48, 1.16), turn=(-0.35, t, 0))

# Books, on whichever shelves they fit.
covers = [material(f"book {i}", c, 0.6, bump=0.1, scale=40) for i, c in enumerate(("#a8485a", "#2f5a8c", "#d9b46a", "#4f7a68", "#e6d6b8", "#7b5a94", "#c77848"))]
for z in (0.12, 0.58, 1.03, 1.49, 1.95):
    x = -4.55
    while x < -3.05:
        w, h = R.uniform(0.05, 0.11), R.uniform(0.24, 0.36)
        if R.random() < 0.88:
            box("book", (w * 0.94, 0.30, h), covers[R.integers(7)], 0.008, at=(x + w / 2, WALL - 0.52, z + h / 2), turn=(0, 0.10 if R.random() < 0.08 else 0, 0))
        else:
            w = 0.24
        x += w

# Rug: a braid, coiled.
rugs = [photo(f"rug {i}", "rough_linen", 0.14, c, rough=1.0) for i, c in enumerate(("#c7748c", "#f4e7cf", "#5f7fb0", "#e0a2ae"))]
for i in range(19):
    r = 0.08 + i * 0.105
    n = max(16, int(r * 90))
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    for k in range(2):
        w = np.sin(a * int(r * 26 + 3) + k * math.pi)
        z = 0.035 + 0.016 * np.cos(a * int(r * 26 + 3) * 2 + k * math.pi)
        tube("braid", np.stack([(r + 0.022 * w) * np.cos(a), (r + 0.022 * w) * np.sin(a) - 0.1, z], -1).tolist(), 0.040, rugs[(0, 0, 0, 1, 1, 2, 2, 1, 0, 3, 1, 2, 2, 1, 3, 0, 1, 2, 2)[i]], loop=True)
him.location = (0, 0, 0.05)

# A few cushions and a heap of eaten-looking worries by the chest.
for i, (x, y, r) in enumerate(((-1.75, 0.5, 0.09), (-1.98, 0.32, 0.075), (2.5, -0.1, 0.15), (2.72, -0.2, 0.16), (2.95, -0.05, 0.15), (2.63, 0.08, 0.17), (2.85, 0.1, 0.16))):
    o = add("old worry", worry.data, None, at=(x, y, r * 0.9 + (0.12 if x > 0 else 0)), size=r)
    o.rotation_euler = (i, i * 2, 0)

# ---------------------------------------------------------------- light and camera


def area(name, at, to, size, power, color, spread=math.pi):
    l = bpy.data.lights.new(name, "AREA")
    l.size, l.energy, l.color, l.spread = size, power, srgb(color)[:3], spread
    o = add(name, l, at=at)
    o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    o.visible_camera = False
    return o


area("lamp", (3.0, -3.6, 4.6), (0, 0, 1.2), 1.5, 430, "#ffd9b0")
area("front", (0.6, -6.5, 3.4), (0, 0, 1.2), 2.6, 260, "#ffe0c0")
area("bounce", (-4.2, -5.0, 2.6), (0, 0, 1.0), 3.0, 45, "#d9ccff")
area("moonlight", (-2.6, 2.2, 4.7), (0.1, 0, 1.4), 1.0, 150, "#9dbcff", 1.0)
area("rim", (2.6, 2.2, 3.4), (0, 0, 1.5), 0.8, 110, "#ffb877", 1.0)
area("room", (0.5, -1.0, 6.4), (0.4, 2.6, 1.0), 4.0, 120, "#ffc48c")
p = bpy.data.lights.new("lantern", "POINT")
p.energy, p.color, p.shadow_soft_size = 34, srgb("#ffb05e")[:3], 0.08
ball("flame", 0.05, glow("flame", "#ffb45a", 60), 16, at=(1.75, WALL - 0.60, 1.32), size=(1, 1, 1.9))
add("lantern light", p, at=(1.75, WALL - 0.60, 1.36))
w = bpy.data.worlds.new("night")
scene.world = w
w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = srgb("#4a5a94")
w.node_tree.nodes["Background"].inputs[1].default_value = 0.10

cam = bpy.data.cameras.new("camera")
co = add("camera", cam, at=(0, -8.4, 1.75))
co.rotation_euler = (Vector((0, 0, 1.42)) - Vector(co.location)).to_track_quat("-Z", "Y").to_euler()
cam.sensor_width = 36
cam.lens = 36 * 8.4 / 6.1  # 6.1 units across where he sits
cam.dof.use_dof, cam.dof.focus_distance, cam.dof.aperture_fstop = True, 7.85, 0.9
scene.camera = co

scene.render.engine = "CYCLES"
c = scene.cycles
c.device, c.samples, c.use_adaptive_sampling, c.adaptive_threshold = "CPU", SAMPLES, True, 0.03
c.use_denoising = False
c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 8, 3, 3, 6, 6
c.sample_clamp_indirect, c.caustics_reflective, c.caustics_refractive = 4, False, False
scene.cycles_curves.shape, scene.cycles_curves.subdivisions = "RIBBONS", 2
scene.render.use_persistent_data = True
r = scene.render
r.resolution_x = r.resolution_y = STAGE
r.resolution_percentage = 100
if "--patch" in args:
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = PATCH[0], PATCH[2]
    r.border_min_y, r.border_max_y = 1 - PATCH[3], 1 - PATCH[1]
layer = scene.view_layers[0]
layer.use_pass_normal = True
layer.cycles.denoising_store_passes = True
r.image_settings.media_type = "MULTI_LAYER_IMAGE"
r.image_settings.file_format, r.image_settings.color_depth = "OPEN_EXR_MULTILAYER", "16"

if "--save" in args:
    set_pose(pose("idle", 0))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(opt("--save", "")), compress=True)
for m in MOMENTS:
    clip, i = m.split(":")
    whole, half = i.removesuffix(".5"), ".5" if i.endswith(".5") else ""
    path = os.path.join(OUT, f"{clip}-{int(whole):03d}{half}.exr")
    if os.path.exists(path):
        continue
    set_pose(pose(clip, float(i)))
    r.filepath = path
    bpy.ops.render.render(write_still=True)
