"""What he does in each clip of the mockup, frame by frame, at 12 frames a second."""
import math

RATE = 12
# How many frames each clip lasts. "sleep" and "idle" go round (and the second half of "sleep"
# is the first played backwards); the others lead from one to the next.
CLIPS = {"sleep": 44, "wake": 22, "idle": 48, "eat": 52}
# The part of the picture that moves: left, top, right, bottom, as shares of the stage.
PATCH = (0.25, 0.30, 0.75, 0.80)

IDLE = dict(
    breath=0, nod=0.02, roll=0.0, turn=0.0, sway=0, squash=0, hat=0, jaw=0, smile=0.7, blink=0,
    look=(0, 0), left=(0.32, 0.72, 0), right=(0.32, 0.72, 0), worry=None,
)  # fmt: skip
SLEEP = IDLE | dict(nod=0.20, roll=0.10, squash=0.55, hat=0.05, smile=0.35, blink=1, left=(0.20, 0.85, 0), right=(0.20, 0.85, 0))


def ease(a, b, x):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


def bump(a, b, x):
    return math.sin(math.pi * min(max((x - a) / (b - a), 0), 1))


def mix(p, q, t):
    r = {}
    for k in p:
        a, b = p[k], q[k]
        if a is None or b is None:
            r[k] = None
        elif isinstance(a, tuple):
            r[k] = tuple(x + (y - x) * t for x, y in zip(a, b))
        else:
            r[k] = a + (b - a) * t
    return r


def pose(clip, i):
    t = i / RATE
    turn = 2 * math.pi * i / CLIPS[clip]
    if clip == "sleep":
        p = dict(SLEEP)
        b = 0.5 - 0.5 * math.cos(turn)
        p["breath"] = 1.6 * b
        p["nod"] += -0.035 * b
        p["roll"] += 0.015 * b
        p["jaw"] = 0.09 * b * b
        return p
    if clip == "idle":
        p = dict(IDLE)
        p["breath"] = 0.5 - 0.5 * math.cos(2 * turn)
        p["roll"] = 0.045 * math.sin(turn)
        p["turn"] = 0.07 * math.sin(turn) * abs(math.sin(turn))
        p["nod"] += 0.02 * math.sin(2 * turn)
        p["look"] = (0.16 * math.sin(turn) * abs(math.sin(turn)), 0.0)
        p["blink"] = max(bump(2.0, 2.34, t), bump(3.42, 3.76, t))
        p["left"] = (0.32 + 0.05 * math.sin(turn), 0.72 + 0.04 * math.sin(turn), 0)
        p["right"] = (0.32 - 0.05 * math.sin(turn), 0.72 - 0.04 * math.sin(turn), 0)
        return p
    if clip == "wake":
        p = mix(SLEEP, IDLE, ease(0.25, 1.3, t))
        # A stretch and a yawn on the way up.
        k = bump(0.2, 1.8, t)
        p["jaw"] = 0.62 * bump(0.25, 1.45, t) ** 1.3
        p["nod"] -= 0.20 * k
        p["breath"] = 1.5 * k
        p["left"] = (p["left"][0] + 2.0 * k, p["left"][1] - 0.45 * k, 0)
        p["right"] = (p["right"][0] + 2.0 * k, p["right"][1] - 0.45 * k, 0)
        p["blink"] = max(1 - ease(1.0, 1.4, t), bump(1.5, 1.8, t))
        return p
    # eat: he sees it, opens wide, it goes in, he chews, gulps and beams.
    p = dict(IDLE)
    end = CLIPS["eat"] / RATE
    fly = ease(0.15, 1.15, t)
    wide = ease(0.25, 0.85, t) * (1 - ease(1.12, 1.32, t))
    chew = ease(1.3, 1.45, t) * (1 - ease(2.5, 2.7, t))
    joy = ease(2.9, 3.2, t) * (1 - ease(3.8, end, t))
    beat = math.sin((t - 1.35) * 2 * math.pi * 2.4)
    p["jaw"] = max(wide, chew * (0.15 + 0.13 * beat), 0.62 * joy)
    p["nod"] += -0.12 * wide + 0.05 * chew * beat + 0.13 * bump(2.55, 2.95, t) - 0.08 * joy
    p["roll"] = 0.05 * chew * math.sin((t - 1.35) * 2 * math.pi * 1.2) + 0.05 * joy
    p["smile"] = 0.7 + 0.5 * chew * (0.5 + 0.5 * beat) + 0.3 * joy
    p["squash"] = 0.35 * bump(1.12, 1.45, t) + 0.5 * bump(2.6, 3.0, t) - 0.25 * joy
    p["hat"] = 0.10 * bump(1.15, 1.45, t) - 0.10 * bump(2.85, 3.3, t)
    up = max(1.45 * wide, 2.05 * joy)
    p["left"] = (0.32 + up, 0.72 - 0.20 * up, 0)
    p["right"] = (0.32 + up, 0.72 - 0.20 * up, 0)
    p["look"] = (0, 0.32 * bump(0.0, 1.0, t))
    p["blink"] = max(0.75 * chew, bump(2.55, 2.95, t), 0.25 * joy)
    if t < 1.2:
        # From the note at the bottom, up in an arc and into his mouth.
        s = 0.17 - 0.075 * fly
        p["worry"] = (0.0, -2.0 + 1.62 * fly, 0.10 + 1.05 * fly + 0.45 * math.sin(math.pi * fly), s, 4 * fly)
    return p
