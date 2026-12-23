"""Makes his sound effects with ElevenLabs: python art/sounds.py [name ...]

Needs ELEVENLABS_API_KEY and ffmpeg. With no names it makes only the ones missing from public/audio/fx.
Each is trimmed so that it starts at once (src/monster/cues.ts counts on that) and evened out in volume. The disco tune comes from art/music.py.
"""
import concurrent.futures as pool
import json, os, re, subprocess, sys, urllib.error, urllib.request

OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio", "fx")
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
HIM = "small cute fluffy cartoon monster, warm soft friendly voice, no words, close up, dry, "
FOLEY = "gentle cartoon sound effect for a cosy children's storybook, close up, dry, no music, "
# name: (seconds, prompt, version of the model if not v2).
# Every take is different, so listen before keeping one.
SOUNDS = {
    # His voice
    "yawn": (3, "one long cute creature yawn, small furry monster, single yawn", "v3"),
    "snore": (1.6, HIM + "one very soft gentle sleeping snore, breathing out"),
    "sneeze": (1, "cute small creature sneeze, single achoo"),
    "sniff": (0.8, "two quick curious little sniffs, small animal nose, no voice", "v3"),
    "hum": (3, HIM + "humming a short happy little tune to himself, mm mm mm"),
    "kiss": (0.8, "single kiss smack, mwah", "v3"),
    "gasp": (0.7, HIM + "one short surprised little gasp, oh"),
    "ooh": (0.9, HIM + "one short curious ooh, rising like a question"),
    "hiccup": (0.6, "single cute hiccup, small cartoon creature, hic!", "v3"),
    "purr": (2.2, "small furry creature purring contentedly, low rolling cat purr, close", "v3"),
    "cheer": (1.6, "cute little furry creature squealing yay with joy, excited, rising", "v3"),
    "roar": (1.8, HIM + "one playful baby dragon roar, more adorable than scary"),
    # His body
    "blow": (1.2, "human blowing out a candle, one breathy puff of air", "v3"),
    "steps": (1.5, "soft slippers footsteps shuffling on carpet, foley", "v3"),
    "plop": (1, "heavy pillow dropped on carpet, single soft thud, foley", "v3"),
    "whoosh": (1, "single soft air whoosh, fabric cape swish, foley", "v3"),
    "rustle": (1, "leather bag being adjusted, cloth and leather foley rustle", "v3"),
    "tada": (1.6, "short triumphant magical ta-da, bright glockenspiel and harp flourish, one hit, C major, playful"),
    # Things around him
    "pop": (1, "one bubble pop, single short mouth pop", "v3"),
    "bubbles": (1.4, FOLEY + "blowing soap bubbles, soft wobbly bubbling"),
    "ting": (1.5, "single high triangle bell hit, clear bright ring, fading out", "v3"),
    "shimmer": (2.5, "magic sparkle, twinkling bell tree chimes, fairy dust, bright and delicate"),
    "flutter": (1.5, "small bird wings flapping quickly, soft foley", "v3"),
    "boop": (0.5, FOLEY + "one cute soft rubbery nose boop"),
    "squeak": (0.6, "rubber squeaky toy squeezed once", "v3"),
    "toybox": (1, FOLEY + "wooden toy box lid springs open with a bouncy boing"),
    # The shows
    "fire": (1.7, "whooshing burst of dragon fire breath, warm roaring flame, starts at once, cartoon, no voice"),
    "ignite": (1.5, "match strike igniting paper, whoomph, flames crackle", "v3"),
    "kettle": (1.6, "small kettle steam whistle rising quickly, playful cartoon steam"),
    "ghost": (1.6, "friendly little cartoon ghost saying ooOOooh, wobbly and silly, cute not scary"),
    "rocket": (1, "firework rocket whistle rising in pitch, screamer, no explosion", "v3"),
    "bang": (2, "firework explosion in the night sky, one deep boom, then crackling sparkles fading"),
    "liftoff": (3, "toy rocket launch, hissing whoosh of flame rising and fading away, crackle"),
    "party": (2.2, "party popper pop then a cheerful short toy brass fanfare, C major, joyful"),
    "harp": (2.6, "one gentle magical rising harp glissando, C major, dreamy, sparkling end"),
    "sleigh": (2.5, "sleigh bells shaking gently, Christmas jingle bells"),
    "musicbox": (3, "slow delicate music box playing a few falling lullaby notes, C major, soft"),
}


def run(*args, data=None):
    return subprocess.run([FFMPEG, "-hide_banner", "-y", *args], input=data, capture_output=True)


def make(name):
    seconds, text, version = (*SOUNDS[name], "v2")[:3]
    body = {"text": text, "duration_seconds": seconds, "prompt_influence": 0.55, "model_id": "eleven_text_to_sound_" + version}
    req = urllib.request.Request(
        "https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128",
        json.dumps(body).encode(),
        {"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            raw, cost = res.read(), res.headers.get("character-cost")
    except urllib.error.HTTPError as error:
        return f"{name}: {error.code} {error.read()[:300]}"
    # Bring the loudest moment to the same level everywhere, then cut the silence at both ends.
    found = run("-i", "pipe:0", "-af", "volumedetect", "-f", "null", "-", data=raw).stderr.decode()
    peak = float(re.search(r"max_volume: (-?[\d.]+)", found)[1])
    trim = "silenceremove=start_periods=1:start_threshold=-34dB:detection=peak"
    clean = f"volume={-3 - peak:.1f}dB,{trim},areverse,{trim},areverse"
    fade = "afade=t=in:d=0.004,areverse,afade=t=in:d=0.08,areverse"
    path = os.path.join(OUT, name + ".mp3")
    done = run("-i", "pipe:0", "-af", f"{clean},{fade}", "-ac", "1", "-b:a", "80k", path, data=raw)
    return f"{name}: {cost} credits, was {peak} dB" + ("" if done.returncode == 0 else done.stderr.decode()[-300:])


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    names = sys.argv[1:] or [n for n in SOUNDS if not os.path.exists(os.path.join(OUT, n + ".mp3"))]
    with pool.ThreadPoolExecutor(3) as workers:
        for line in workers.map(make, names):
            print(line, flush=True)
