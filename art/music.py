"""Composes the music with ElevenLabs: python art/music.py sleep|awake|disco out.mp3

Needs ELEVENLABS_API_KEY. Every take is different. The first two then go through art/loop.py; the
disco tune (public/audio/fx/disco.mp3) is cut to the ten seconds of its show instead.
"""

import json
import os
import sys
import urllib.request

BASE = "Instrumental, no vocals, no drum kit. "
TUNES = {
"sleep":(56000,"Tender storybook lullaby for a sleeping little monster in a moonlit bedroom. Waltz in 3/4, 72 BPM, C major. A memorable, simple music box and celesta melody over warm felt piano, soft pizzicato cello and a hushed choir-like pad. Intimate, handmade, slightly wonky and magical, like a Studio Ghibli or Joe Hisaishi miniature. Steady tempo and even volume from the first bar to the last, no intro build, no big ending. "+ BASE),
"awake":(96000,"Playful, cosy theme for a friendly fluffy monster who eats children's worries. 100 BPM, 4/4, C major. Bouncy bassoon and pizzicato strings, clarinet and glockenspiel trading a catchy whimsical melody, muted toy piano, brushed shaker, warm upright bass. Handmade chamber orchestra, like a Studio Ghibli or Aardman film score, curious and kind with a tender middle section on felt piano, never corporate, never ukulele, never elevator music. Steady tempo throughout, no long intro, no big ending. "+ BASE),
"disco":(12000,"Funky cosy disco groove for a dancing fluffy monster, exactly 120 BPM, 4/4, C major. Four on the floor kick, claps, open hats, slap bass, wah guitar, bright string stabs, glockenspiel. Starts at full groove on the very first beat, no intro. Instrumental."),
}

length, prompt = TUNES[sys.argv[1]]
body = {"prompt": prompt, "music_length_ms": length, "model_id": "music_v2_5", "force_instrumental": True}
request = urllib.request.Request(
    "https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128",
    json.dumps(body).encode(),
    {"xi-api-key": os.environ["ELEVENLABS_API_KEY"], "Content-Type": "application/json"},
)
with urllib.request.urlopen(request, timeout=300) as answer, open(sys.argv[2], "wb") as out:
    out.write(answer.read())
