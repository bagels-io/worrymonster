"""Carry the bedroom floor on below the photo, for tall screens.

Every board points at one vanishing point, so the line from that point through a
pixel stays on the same board. Each line takes the usual colour of its last few
photo rows, which keeps boards and gaps but drops knots, joints and the rug's
shadow, and then gets fresh grain running the same way.

    python art/floor.py   (needs numpy and opencv)
"""
import sys

import cv2
import numpy as np

VANISH = 83.2, 302.1
room = cv2.imread("public/img/bg.jpg").astype(np.float32)
h, w = room.shape[:2]
H = 384  # rows to make
OVER = 24  # of those, how many fade in over the end of the photo


def sample(img, rows, slope):
    return cv2.remap(img, (VANISH[0] + slope * (rows - VANISH[1])).astype(np.float32),
                     rows.astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


yy, xx = np.mgrid[h - OVER:h - OVER + H, 0:w].astype(np.float32)
slope = (xx - VANISH[0]) / (yy - VANISH[1])
# One column per line through the vanishing point, one row per photo row.
N = 4096
lo, hi = -0.2, (w - VANISH[0]) / (h - 1 - VANISH[1])
lines, last = np.meshgrid(np.linspace(lo, hi, N), np.arange(h - 34, h - 1))
fan = sample(room, last, lines)
level = cv2.GaussianBlur(fan, (0, 0), 150, sigmaY=0.1, borderType=cv2.BORDER_REFLECT)
usual = np.median(fan * (np.median(level, axis=(0, 1)) / level) ** 0.8, axis=0)[None]
u = ((slope - lo) / (hi - lo) * (N - 1)).astype(np.float32)
flat = cv2.remap(usual.astype(np.float32), u, np.zeros_like(u), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

# Grain: noise drawn out along the boards, wandering a little.
r = np.random.default_rng(4)
far = np.log((yy - VANISH[1]) / (h - 1 - VANISH[1]))
grain = np.zeros((H, w), np.float32)
for across, along, amount in ((1.1, 9, 0.07), (3.5, 16, 0.07), (12, 26, 0.05)):
    n = cv2.GaussianBlur(r.standard_normal((512, N)).astype(np.float32), (0, 0), across, sigmaY=along)
    grain += amount * cv2.remap(n / n.std(), u + 5 * np.sin(far * 21 + slope * 9), (far * 700).astype(np.float32),
                                cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
floor = flat * (1 + grain)[..., None]

# Start from the photo's own light at the join and settle within a hand's width.
edge = cv2.GaussianBlur(room[h - 6:].mean(0)[None], (0, 0), 14, borderType=cv2.BORDER_REFLECT)
mine = cv2.GaussianBlur(floor[OVER - 6:OVER].mean(0)[None], (0, 0), 14, borderType=cv2.BORDER_REFLECT)
ease = np.exp(-np.abs(yy - h) / 45)[..., None]
start = cv2.remap(edge / mine, (VANISH[0] + slope * (h - 1 - VANISH[1])).astype(np.float32),
                  np.zeros_like(u), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
floor *= 1 + (np.clip(start, 0.5, 1.8) - 1) * ease
fade = np.linspace(0, 1, OVER)[:, None, None]
floor[:OVER] = room[h - OVER:] * (1 - fade) + floor[:OVER] * fade
floor = np.clip(floor, 0, 255).astype(np.uint8)
cv2.imwrite("public/img/floor.jpg", floor, [cv2.IMWRITE_JPEG_QUALITY, 84])
if len(sys.argv) > 1:  # a picture of the join, to check it by eye
    cv2.imwrite(sys.argv[1], np.vstack([room[int(h * 0.75):h - OVER].astype(np.uint8), floor]))
