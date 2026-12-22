"""Even out the wall by the corner of the bedroom, where the painting had a grey
patch with a straight edge down it.

Each row of the patch takes the wall's own colour from just past the edge, darker
towards the corner. Stars, lights and wood keep theirs. Works from art/room.jpg
and writes public/img/room.webp.

    python art/wall.py   (needs numpy, opencv and pillow)
"""
import cv2
import numpy as np
from PIL import Image

CORNER, CLEAR = 785, 874  # the corner, and where the wall is a clean blue
TOP, BOTTOM = 70, 440

room = np.asarray(Image.open("art/room.jpg").convert("RGB")).astype(np.float32)
h, w = room.shape[:2]
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


r, g, b = np.moveaxis(room, 2, 0)
# How much a pixel is plain wall: bluish, and no brighter than the wall around it.
near = cv2.medianBlur(room.astype(np.uint8), 31).astype(np.float32)
wall = smooth(b - r, -2, 5) * (1 - smooth(room.sum(2) - near.sum(2), 25, 60)) * (xx > CORNER + 1)


def blur(sigma, keep):
    k = lambda a: cv2.GaussianBlur(a, (0, 0), sigma)
    return k(room * keep[..., None]) / (k(keep)[..., None] + 1e-3), k(keep)


low, sure = blur(5, wall)
clean = wall * (xx > CLEAR - 10) * (xx < CLEAR + 50)
row = (room * clean[..., None]).sum(1) / (clean.sum(1)[:, None] + 1e-3)
row = cv2.GaussianBlur(row.reshape(h, 1, 3), (1, 61), 0, sigmaY=14)
shade = 0.6 + 0.4 * smooth(xx, CORNER - 25, CLEAR)
want = row * shade[..., None]
gain = np.clip(want / np.maximum(low, 1), 0.7, 2.2)
warm = smooth(b - r, -4, 8)  # the lights' own glow stays warm
warm = cv2.GaussianBlur(warm, (0, 0), 3) * smooth(sure, 0.1, 0.5)
where = (xx > CORNER) * (1 - smooth(xx, CLEAR - 14, CLEAR + 6)) * smooth(yy, TOP, TOP + 90) * (1 - smooth(yy, BOTTOM - 40, BOTTOM)) * warm
out = room * (1 + (gain - 1) * where[..., None])
Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8)).save("public/img/room.webp", quality=88, method=6)
