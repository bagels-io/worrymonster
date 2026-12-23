"""Cut a piece of music so that it can go round for ever: python art/loop.py in.mp3 out.mp3 start end

Both times must be the first beat of a bar, at places in the tune that sound alike. The file keeps
its opening, which is heard once. The last moment before `end` melts into what comes before `start`,
and the music then carries on a little, so it doesn't matter that MP3 shifts everything by a few
milliseconds. The page loops from `start` to `end` (see src/monster/music.ts). Needs numpy and ffmpeg.
"""

import os
import re
import subprocess
import sys

import numpy as np

FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
RATE = 44100
FADE = int(0.18 * RATE)
source, target, start, end = sys.argv[1], sys.argv[2], *(round(float(x) * RATE) for x in sys.argv[3:5])


def run(*args, data=None):
    return subprocess.run([FFMPEG, "-hide_banner", "-y", *args], input=data, capture_output=True, check=True)


RAW = ["-f", "f32le", "-ar", str(RATE), "-ac", "2"]
sound = np.frombuffer(run("-i", source, *RAW, "-").stdout, "<f4").reshape(-1, 2).copy()
into = np.sin(np.linspace(0, np.pi / 2, FADE))[:, None]
before, after = sound[start - FADE : start], sound[end - FADE : end]
# Where the two are the very same notes they add up, so keep their joint power level.
alike = float((before * after).sum() / np.sqrt((before**2).sum() * (after**2).sum()))
mixed = (before * into + after * into[::-1]) / np.sqrt(1 + 2 * alike * into * into[::-1])
looped = np.concatenate([sound[: end - FADE], mixed, sound[start : start + RATE // 4]])
found = run(*RAW, "-i", "-", "-af", "ebur128", "-f", "null", "-", data=looped.astype("<f4").tobytes()).stderr.decode()
loudness = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", found)[-1])
looped *= 10 ** ((-17 - loudness) / 20)
run(*RAW, "-i", "-", "-af", "alimiter=limit=0.9:level=0", "-b:a", "96k", target, data=looped.astype("<f4").tobytes())
print(f"{target}: {len(looped) / RATE:.2f}s, was {loudness} LUFS, joint {alike:.2f}")
