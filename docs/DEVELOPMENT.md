# How Worry Monster works

Notes for anyone working on the code. For what it is, see the [README](../README.md).

## Run it

```sh
npm ci
npm run dev -- -p 3301            # http://localhost:3301
npm run check                     # lint, typecheck, unit tests
npm run build && PORT=3301 npm run test:e2e # Playwright at phone and desktop widths
```

Use HTTPS for microphone access outside localhost.

## What is where

| Path                                | What                                                                                                                 |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `src/app/`                          | The page, its styles, `api/count` (everyone's total) and `up` (the health check deploy.sh uses).                     |
| `src/components/`                   | The help and clue bubbles, the share menu, the logo, and `start-monster.tsx`, which starts the scene in the browser. |
| `src/offline/`                      | The service worker, which lets the page run with no internet.                                                        |
| `src/monster/`                      | The scene, in Three.js. `main.ts` runs it; the monster, room, voice input, replies and safety check.                 |
| `src/server/count.ts`               | The total of worries eaten, with a limit per visitor.                                                                |
| `src/server/db.ts`                  | SQLite (node:sqlite): `all`, `get`, `run`, plain SQL. The database is `data/app.db`.                                 |
| `migrations/`                       | Numbered SQL files, applied in order on first use; `PRAGMA user_version` records the last.                           |
| `src/server/env.ts`                 | Environment variables, checked with Zod. The list is in `.env.example`.                                              |
| `art/`                              | Full-quality originals of the art, and the scripts that turn them into his moving parts.                             |
| `public/`                           | Art, his moving parts (`rig/`), sounds and the speech model.                                                         |
| `scripts/`                          | Starting a browser, for screenshots or your own scripts, so that runs take turns.                                    |
| `scripts/film*.mjs`                 | A short film of him, drawn frame by frame from `/demo`, with its sound.                                              |
| `src/app/demo/`                     | A new look on trial: the same page inside `data-look="real"`. `src/monster/look.ts` switches on it.                  |
| `tests/unit/`, `tests/e2e/`         | Vitest and Playwright.                                                                                               |
| `deploy.sh`, `ecosystem.config.cjs` | Production: deploy.bagels.io builds each push in ~/worrymonster-releases, then PM2 switches to it.                   |

Before the database, the total was kept in `data/total.json`. The first request carries it over and leaves that file alone.

A shared link shows `src/app/opengraph-image.jpg` (1200×630). `node art/card.mjs <folder>` makes it, laying the logo and words over `art/card.jpg`, and puts a tall 4:5 version from `art/card-tall.jpg` in the folder, for posting as a picture. Both pictures were made with Nano Banana from `art/open.png` and `art/room.jpg`.

## Where it differs from the default stack

It is built on the stack shared by the author's other sites: Next.js, TypeScript, Tailwind and SQLite.

- **No shadcn/ui, icons or light/dark themes.** This is one illustrated scene with its own buttons and paper. Its look is written in `globals.css` against the scene's state (`data-state` on `#app`), on top of Tailwind.
- **The scene isn't written in React.** It redraws every frame, so `src/monster/main.ts` drives the canvas and the page's markup directly. React renders that markup once and leaves it alone.
- **No login.** The site is public, so the template's SSO gate is left out.

## Privacy and audio

Only the total number of worries eaten by everyone is saved, on the server through `/api/count`. Each browser also remembers its own count, which makes him grow a little between visits (never while you watch). The worries themselves never leave the browser. English speech recognition runs in the browser using vosk-browser and the bundled Vosk small English US 0.15 model (Apache 2.0). Voice input downloads the model on demand. The safety check uses a local phrase list and cannot identify every unsafe situation. The help link opens a separate website.

There is a lullaby while he sleeps and a livelier theme once he is awake (`src/monster/music.ts`); they and the sound effects load after the page is up. Some browsers require interaction before audible playback. What he says as he wakes, and again each time his reply is put away, is in `src/monster/hellos.json` (a different one each time), and his replies are in `src/monster/replies.json`; each corresponds in order to the numbered audio files, `hello-01.mp3` and `reply-01.mp3` onwards. `art/voice.py` records them, with the voice and settings to use for new lines. No ElevenLabs key is needed at runtime.

The room keeps time with the music. His theme is exactly 100 beats a minute, so his own dancing and humming start on its beat, while the disco has a faster tune and a dance to match. `pulse.ts` listens to the low notes and makes the lamps, the bulbs, the moonlight and the mirror ball swell gently with them. That stops for reduced motion, for a serious worry, and while someone is writing or speaking.

## Installed and offline

He can be installed as an app (`src/app/manifest.ts`; `node art/icons.mjs` makes the icons), and runs with no internet. "Get the app" on the sleeping screen (`src/components/keep.tsx`) offers both.

- **The page** and everything on it, about 5 MB, is kept for every visitor by a service worker, `src/offline/worker.js`. With internet, the latest page is always fetched first.
- **Voice**, about 45 MB more, is kept once someone presses Download there or uses the microphone (`src/lib/offline.ts`).
- `npm run build` ends with `scripts/offline.mjs`, which writes `public/sw.js`: the worker plus the list of this build's files. New files in `public/img`, `rig`, `audio` and `icons` are included by themselves; anything the page needs from elsewhere has to be added there. `npm run dev` has no worker.
- Worries eaten offline are added to everyone's total next time there is internet. Only how many is remembered.
- A new speech model needs a new file name: browsers that have unpacked one keep using it.

## Art

`art/` holds the full-quality originals. The page loads smaller WebP copies from `public/img/`, so after changing an original, export it again at about quality 90.

The monster is a stack of layers cut from the reference drawings: hat, head, paws, satchel, tummy and feet, plus about 15,000 strands of fur. `art/build.py` cuts them out, repaints what each layer was hiding, works out the lighting and lays a plain patch of fur. It writes `public/rig/` and `src/monster/rig.json`. `art/floor.py` carries the floorboards on below the room for tall screens and writes `public/img/floor.webp`, and `art/wall.py` evens out a patch of the wall and writes `public/img/room.webp`. They need Python with NumPy, SciPy, OpenCV and Pillow, and only have to run again when a drawing changes.

`art/logo.py` cuts the logo into its letters, hat, horns, moon and stars, and fills in what they were hiding. It writes `public/img/logo-felt.webp`, `public/img/logo-parts.webp` and `src/components/logo-parts.json`; `src/components/logo.tsx` lays the pieces out and `globals.css` moves them. With reduced motion they stay still.

`node art/flags.mjs` cuts out the flags at the top of the page, whose icons are sewn on, and writes `public/img/flags.webp`. `art/flags.png` was made with Nano Banana, using `art/logo.png` as a guide to the felt. `node art/egg.mjs` makes the egg and GitHub flags, `art/flag-egg.png` and `art/flag-github.png`, out of one of those.

The sound effects in `public/audio/fx/` come from `art/sounds.py` and the music from `art/music.py`, both made with ElevenLabs. `art/loop.py` cuts a tune so that it goes round without a seam.

`node art/film.mjs <url> <out.mp4>` makes the promo film, 1080×1920, or 1920×1080 with `--wide`: a worry is written, he eats it, the total goes up, and the logo. It films the real page one frame at a time and lays the words and the soundtrack over it, so it can be made again whenever he changes. It needs ffmpeg and a running build, and answers for the counter itself, so nothing is added to anyone's total.

The layers only have a front. When he twirls they fade into rounded 3D shapes (`solid.ts`) that share his pose and wear the same art in front, with the plain fur (`wool.webp`) on the sides and back. His hat and satchel are only resting on him, so they are always 3D, and `loose.ts` gives them weight of their own: they get thrown, fall, land and bounce, and their brim, crown, flap and canvas bend. In the drawn layers they are cleared from the depth buffer on either side, so they only hide themselves. Nobody drew his legs standing up, so those are always 3D: they stay planted on the rug and step round as he turns, and swap with the drawn feet once he has sat down.

| File in `src/monster/` | What                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `idle.ts`              | What he does while he waits, as targets for each part of him.                                             |
| `monster.ts`           | The performance: turns what is happening into targets, then lets springs carry the weight.                |
| `rig.ts`, `arm.ts`     | Drawing: bends the layers, paints his face, grows and lights the fur, solves his reaches.                 |
| `solid.ts`             | His rounded shapes for the twirl: skull, horns, body, tail, limbs, hat and bag, and their fur.            |
| `loose.ts`             | How his hat and satchel fall, swing, bounce and bend, being only loosely on him.                          |
| `motion.ts`            | Springs, blinks and lip sync. It reads the recorded voices, so his mouth fits the words.                  |
| `sparks.ts`            | Small floating things: Zs, dust, crumbs, hearts and confetti.                                             |
| `fx.ts`                | Fire, smoke that climbs and spreads as it cools, bubbles, fireworks and the light they throw, on the GPU. |
| `shows.ts`             | The shows: what appears when, and his part in each.                                                       |
| `synth.ts`             | Their sounds: recordings, or something made on the spot until those have loaded.                          |
| `cues.ts`              | Which sound goes with which moment of each of his moves.                                                  |
| `foley.ts`, `music.ts` | Load and play the recorded effects and the two pieces of music.                                           |
| `pulse.ts`             | Hears the low notes of the music, for the lights to swell with.                                           |
| `magic.ts`             | What sets them off: magic words, the secret keys and the time of year.                                    |
| `seasons.ts`           | What is going on outside the windows at those times.                                                      |

The picture is made the way a modern game makes one, and everything in it takes the same steps:

| File in `src/monster/` | What                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `light.ts`             | Unwraps the room picture into a high dynamic range panorama, and lights every object from it with the same physically based shading.             |
| `surface.ts`           | Works out normal, roughness and crevice maps from the painted art, once, on the graphics card.                                                   |
| `backdrop.ts`          | The room: where its floor and walls are, his shadows and reflection on the boards, contact shadows, haze and moonbeams.                          |
| `paper.ts`             | The note: its paper, ink and light.                                                                                                              |
| `sheet.ts`             | How the note moves: a sheet that bends but doesn't stretch, in air, gripped, then squeezed into a ball.                                          |
| `pipeline.ts`          | The camera: temporal anti-aliasing, motion blur, bloom, the film curve, and the grades a slower device steps down through to keep things smooth. |

Every material writes two things: its colour in linear light, and how far that pixel has moved since the last frame. A new one has to do both, or it will smear.

Open `/sleep-options.html` to compare alternative sleep animations.

## The realistic mockup

`art/unreal/` keeps a mockup of him with film-quality fur and light, standing in for an Unreal Engine 5.9 version (Unreal can't run on this machine). It is kept for reference and isn't on the site. It plays short films over a still of the room and leaves the total of worries alone. The films are made with Blender 5 (Cycles), in this order; each script's usage is at its top:

1. `shape.py` models his body and grows his fur.
2. `scene.py` builds the room around him and draws it. `poses.py` says what he does in each film.
3. `finish.py` cleans off the noise, then adds the glow and film colours.
4. `films.py` makes the films and the still, in `page/img/`.

To see it again at `/unreal`, move `page/page.tsx` and `page/realistic-monster.tsx` to `src/app/unreal/`, `page/img/` to `public/img/unreal/`, and `page/unreal.spec.ts` to `tests/e2e/`.

The floorboards, fabrics and some of the furniture are from [Poly Haven](https://polyhaven.com) (CC0).

## Easter eggs

The egg flag at the top of the page gives clues to a few of these (`src/components/hints.tsx`), and leaves the rest to be found.

- **Magic words**, when they are the whole note: dragon, boo, disco, party time, bubbles, rainbow, yay, space, snow, thank you and good night, with a few other spellings of each in `magic.ts`. "Abracadabra" picks one. Every tenth worry gets fireworks.
- **Spicy worries.** Some notes catch fire and come back out as dragon breath, but never one that mentions fire.
- **Things to tap:** his horns, his nose, his tummy six times quickly, bubbles and balloons, the toy box, the teddy, the moon and the lights.
- **Outside the windows:** snow and a sleigh in December, fireworks at New Year and on Bonfire Night, hearts on Valentine's Day, bats and a small ghost at Halloween.
- **At a keyboard:** ↑ ↑ ↓ ↓ ← → ← → B A.

A magic word has to be something nobody would write as a worry: "fire", "ghosts" and "party" are left out on purpose. The safety check always comes first. With reduced motion turned on in the browser, there are no shows.

### Favicon prompt

Create a square, transparent vector favicon of Worry Monster's face. Centre the lavender fluffy cheeks, two peach horns, little rounded ears, glossy dark eyes with white highlights and a tiny curved smile. Tilt a warm cream safari hat over the right horn. Use a dark plum outline, simple shapes and strong contrast at 16 and 32 pixels. Keep the whole face in frame. Omit lettering and scenery.
