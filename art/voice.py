"""Records what he says with ElevenLabs: python art/voice.py [name ...]   e.g. hello-03 reply-07

The words are in src/monster/hellos.json (said as he wakes) and replies.json (said after eating), numbered from 01
in order. Needs ELEVENLABS_API_KEY and ffmpeg. With no names it makes only the ones missing from public/audio.
Every take is different, so listen before keeping one. The voice, model and settings are those of the first replies.
"""
import json, os, re, subprocess, sys, urllib.request

ROOT = os.path.join(os.path.dirname(__file__), "..")
FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
VOICE = "bTrXJpbeuC5KgriLhQeC"  # "Peter"
MODEL = "eleven_turbo_v2_5"
SETTINGS = {"stability": 0.5, "similarity_boost": 0.75, "style": 0.25, "use_speaker_boost": True, "speed": 1.0}
LOUDNESS = -20.5  # LUFS, about what the replies are


def lines():
    for kind, file in (("hello", "hellos"), ("reply", "replies")):
        with open(os.path.join(ROOT, "src", "monster", file + ".json")) as f:
            for i, text in enumerate(json.load(f), 1):
                yield f"{kind}-{i:02d}", text


def ffmpeg(*args, data):
    return subprocess.run([FFMPEG, "-hide_banner", "-y", *args], input=data, capture_output=True, check=True)


def make(name, text, path):
    request = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE}?output_format=mp3_44100_128",
        json.dumps({"text": text, "model_id": MODEL, "voice_settings": SETTINGS}).encode(),
        {"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=90) as answer:
        raw = answer.read()
    heard = ffmpeg("-i", "pipe:0", "-af", "ebur128=peak=true", "-f", "null", "-", data=raw).stderr.decode()
    loud = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", heard)[-1])
    peak = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", heard)[-1])
    gain = min(LOUDNESS - loud, -2 - peak)
    ffmpeg("-i", "pipe:0", "-af", f"volume={gain:.1f}dB", "-ac", "1", "-b:a", "128k", path, data=raw)
    print(f"{name}: {text} ({loud} LUFS, {gain:+.1f} dB)", flush=True)


if __name__ == "__main__":
    for name, text in lines():
        path = os.path.join(ROOT, "public", "audio", name + ".mp3")
        if name in sys.argv[1:] or (len(sys.argv) == 1 and not os.path.exists(path)):
            make(name, text, path)
