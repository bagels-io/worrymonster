"""Turns the finished pictures into the mockup's films and its still of the room.

  films.py <pictures of the patch> <picture of the whole room, sleeping> <out folder> <ffmpeg>

Pictures are drawn at up to 12 a second. Where every other one was skipped to save time, and to get to
24 a second, the ones between are worked out from how each point moves between its neighbours. That leaves
ghosts where he moves fast, so there draw the real ones as well: eat:3.5, for one.
"""
import os
import subprocess
import sys

import cv2
import numpy as np

from poses import CLIPS

frames, room, out, ffmpeg = sys.argv[1:]
SPEED = os.environ.get("SPEED", "2")  # up to 8, for a quick look
os.makedirs(out, exist_ok=True)
flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)


def read(clip, i):
    path = os.path.join(frames, f"{clip}-{i}.png")
    return cv2.imread(path) if os.path.exists(path) else None


def between(a, b):
    ga, gb = (cv2.cvtColor(p, cv2.COLOR_BGR2GRAY) for p in (a, b))
    y, x = np.mgrid[: a.shape[0], : a.shape[1]].astype("f4")
    sides = []
    for p, f in ((a, flow.calc(gb, ga, None)), (b, flow.calc(ga, gb, None))):
        sides.append(cv2.remap(p, x + f[..., 0] / 2, y + f[..., 1] / 2, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype("f4"))
    # Where the two disagree, something appeared or went: a plain mix is safer there.
    off = cv2.GaussianBlur(np.abs(sides[0] - sides[1]).max(2), (0, 0), 3)[..., None]
    k = np.clip((off - 14) / 20, 0, 1)
    return ((sides[0] + sides[1]) / 2 * (1 - k) + (a.astype("f4") + b) / 2 * k + 0.5).clip(0, 255).astype("u1")


def fill(clip, pictures, end):
    """A picture for each None, then one between each two. The end is what comes next, and isn't kept."""
    p = pictures + [end]
    for i, q in enumerate(p):
        if q is None:
            p[i] = between(p[i - 1], p[i + 1])
    film = []
    for i, (a, b) in enumerate(zip(p, p[1:])):
        half = read(clip, f"{i:03d}.5")
        film += [a, between(a, b) if half is None else half]
    return film


for clip, n in CLIPS.items():
    p = [read(clip, f"{i:03d}") for i in range(n)]
    if clip == "sleep":
        p = [q if i <= n // 2 else p[n - i] for i, q in enumerate(p)]
    p = fill(clip, p, p[0] if clip in ("sleep", "idle") else read("idle", "000"))
    h, w = p[0].shape[:2]
    # Two kinds, as not every browser plays both.
    for kind in (
        ["-c:v", "libvpx-vp9", "-crf", "27", "-b:v", "0", "-row-mt", "1", "-threads", "4", "-cpu-used", SPEED, clip + ".webm"],
        ["-c:v", "libx264", "-crf", "21", "-preset", "slow", "-movflags", "+faststart", clip + ".mp4"],
    ):
        subprocess.run(
            [ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", "24", "-i", "-"]
            + ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"]
            + ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
            + kind[:-1] + [os.path.join(out, kind[-1])],
            input=b"".join(q.tobytes() for q in p),
            check=True,
        )  # fmt: skip
cv2.imwrite(os.path.join(out, "room.webp"), cv2.imread(room), [cv2.IMWRITE_WEBP_QUALITY, 86])
