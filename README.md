# Worry Monster

A Vite and Three.js single-page app. Wake the monster, type or dictate a worry, then feed him the note. He stays awake after his reply, ready for another worry, with a smaller logo than on the sleeping screen. There are no accounts or database; `data/total.json` holds one number, the total of worries eaten by everyone.

Run `npm ci` and `npm run dev` for local development on port 5183. Run `npm test` for animation tests. With the dev server running, install Chromium with `npx playwright install chromium` and run `npm run test:e2e` for the browser smoke test.

Build with `npm run build`. Serve the contents of `dist/` at the site root or use `npm start` for the local production server. The existing PM2 setup uses port 3301 and the health endpoint at `/up`. Use HTTPS for microphone access outside localhost.

## Privacy and audio

Only the total number of worries eaten by everyone is saved, on the server through `/api/count`. Each browser also remembers its own count, which makes him grow a little. The worries themselves never leave the browser. English speech recognition runs in the browser using vosk-browser and the bundled Vosk small English US 0.15 model (Apache 2.0). Voice input downloads the model on demand. The safety check uses a local phrase list and cannot identify every unsafe situation. The help link opens a separate website.

The lullaby is queued on page load. Some browsers require interaction before audible playback. Voice replies in `replies.json` correspond in order to the numbered audio files. No ElevenLabs key is needed at runtime.

## Art

`art/` holds the full-quality originals. The page loads smaller WebP copies from `public/img/`, so after changing an original, export it again at about quality 90.

The seated reference art supplies the textures for front-facing articulated meshes. Open `/sleep-options.html` to compare alternative sleep animations.

### Favicon prompt

Create a square, transparent vector favicon of Worry Monster's face. Centre the lavender fluffy cheeks, two peach horns, little rounded ears, glossy dark eyes with white highlights and a tiny curved smile. Tilt a warm cream safari hat over the right horn. Use a dark plum outline, simple shapes and strong contrast at 16 and 32 pixels. Keep the whole face in frame. Omit lettering and scenery.
