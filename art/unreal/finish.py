"""Turns scene.py's raw renders into finished pictures: noise removed, glow, film colour, a little grain.

  python finish.py <folder of .exr> <folder for .png> [name ...]

Needs NumPy, OpenCV and OpenEXR. DENOISER names a program around Intel Open Image Denoise: for each line
"file width height" it reads colour, albedo and normal from the file, writes the result after them, and says ok.
"""
import glob
import os
import subprocess
import sys
import tempfile

import cv2
import numpy as np
import OpenEXR

# The denoiser runs as its own program, so that it can be a build for another kind of Linux.
denoiser = subprocess.Popen([os.environ["DENOISER"]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)


def clean(color, albedo, normal):
    h, w = color.shape[:2]
    with tempfile.NamedTemporaryFile(dir="/dev/shm") as f:
        np.concatenate([color, albedo, normal, color]).tofile(f)
        f.flush()
        denoiser.stdin.write(f"{f.name} {w} {h}\n")
        denoiser.stdin.flush()
        assert denoiser.stdout.readline() == "ok\n"
        return np.fromfile(f.name, "f4", offset=h * w * 36).reshape(h, w, 3)


def film(x):
    """AgX: bright colours fade towards white the way film does, in place of clipping."""
    into = np.array([[0.842479, 0.0784336, 0.0792237], [0.0423303, 0.878469, 0.0791661], [0.0423757, 0.0784336, 0.879142]])
    back = np.array([[1.196879, -0.0980209, -0.0990297], [-0.0528968, 1.151903, -0.0989612], [-0.0529716, -0.0980434, 1.151073]])
    v = np.log2(np.maximum(x @ into.T, 1e-10))
    v = np.clip((v + 12.47393) / (4.026069 + 12.47393), 0, 1)
    v2, v4 = v * v, v**4
    v = 15.5 * v4 * v2 - 40.14 * v4 * v + 31.96 * v4 - 6.868 * v2 * v + 0.4298 * v2 + 0.1191 * v - 0.00232
    # A touch more contrast and colour.
    grey = (v @ np.array([0.2126, 0.7152, 0.0722]))[..., None]
    v = grey + (np.maximum(v, 0) ** 1.18 - grey) * 1.28
    return np.clip(np.maximum(v, 0) @ back.T, 0, 1)


def part(ch, name):
    k = next((k for k in ch if k.endswith(name)), None)
    if k:
        return np.ascontiguousarray(ch[k].pixels[..., :3].astype("f4"))
    return np.stack([next(ch[k] for k in ch if k.endswith(f"{name}.{c}")).pixels for c in ("RGB" if "Normal" not in name else "XYZ")], -1).astype("f4")


src, dst, names = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(dst, exist_ok=True)
for path in sorted(glob.glob(f"{src}/*.exr")):
    base = os.path.basename(path)[:-4]
    if names and base not in names:
        continue
    ch = {}
    for layer in OpenEXR.File(path, separate_channels=True).parts:
        ch |= layer.channels
    x = clean(part(ch, "Combined"), np.clip(part(ch, "Denoising Albedo"), 0, 1), part(ch, "Denoising Normal"))
    # Glow, sized to the whole stage so that the moving part matches the still room.
    stage = float(os.environ.get("STAGE", max(x.shape[:2])))
    hot = np.minimum(np.maximum(x - 1.6, 0), 12)
    for s, k in ((0.004, 0.09), (0.014, 0.05), (0.045, 0.022)):
        x = x + k * cv2.GaussianBlur(hot, (0, 0), s * stage)
    y = film(x * float(os.environ.get("EXPOSURE", 1.0)))
    cv2.imwrite(f"{dst}/{base}.png", (np.clip(y, 0, 1)[..., ::-1] * 255 + 0.5).astype("u1"))
