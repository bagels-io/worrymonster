import type { CSSProperties } from "react";
import { preload } from "react-dom";
import { Help } from "@/components/help";
import { Hints } from "@/components/hints";
import { Keep } from "@/components/keep";
import { Logo } from "@/components/logo";
import { Share } from "@/components/share";
import { StartMonster } from "@/components/start-monster";
import { asset } from "@/lib/asset";
import { site } from "@/lib/site";

// What the scene draws, fetched before its code arrives.
const art = ["/img/room", "/img/floor", "/rig/atlas", "/rig/shape", "/rig/aux"] as const;

const jar = "M12 13C5 17 4 22 4 28V60Q4 69 13 69H45Q54 69 54 60V28C54 22 53 17 46 13Z";
// The crumpled worries in the jar: where each sits, its size, turn and paper colour.
const worries = [
  [15, 60, 0.8, 0, "#fff4dc"],
  [31, 61, 0.8, 40, "#f0e2ca"],
  [45, 59, 0.7, 80, "#fff4dc"],
  [22, 47, 0.8, 120, "#f6e9d2"],
  [39, 47, 0.8, 200, "#fff8e8"],
  [12, 36, 0.6, 60, "#fff4dc"],
  [29, 34, 0.7, 10, "#f0e2ca"],
] as const;

const Crumpled = ({ fill }: { fill: string }) => (
  <>
    <path fill={fill} d="M-9-3-5-9 2-10 8-6 10 1 6 8-1 10-8 6Z" />
    <path fill="none" stroke="#b9a78f" strokeWidth="1.1" d="M-9-3-2-2 2-10M-2-2 1 4 10 1M1 4-1 10M-2-2-8 6" />
  </>
);

// Everything on the page, asleep and loading. src/monster/main.ts takes over from here: it draws the
// room behind this markup and switches the sections by changing data-state on #app.
export default function Home() {
  // The scene's texture loader asks for its pictures with CORS on, so those have to match to be reused.
  for (const name of art)
    preload(asset(`${name}.webp`), { as: "image", crossOrigin: name.startsWith("/rig") ? "anonymous" : undefined });
  preload(asset("/img/logo-parts.webp"), { as: "image" });
  preload(asset("/img/flags.webp"), { as: "image" });
  preload(asset("/rig/fur.bin"), { as: "fetch", crossOrigin: "anonymous" });
  return (
    <div
      id="app"
      data-state="sleep"
      data-loading=""
      style={{ "--flags": `url("${asset("/img/flags.webp")}")` } as CSSProperties}
    >
      <div id="loading" role="status">
        <svg width="86" height="76" viewBox="0 0 86 76" fill="#ffda84" aria-hidden="true">
          <path d="M47 7a31 31 0 1 0 24 47A29 29 0 0 1 47 7" />
          <path
            fill="#fff4cf"
            d="M64 6l2.5 8.5L75 17l-8.5 2.5L64 28l-2.5-8.5L53 17l8.5-2.5zM52 30l1.5 5.5L59 37l-5.5 1.5L52 44l-1.5-5.5L45 37l5.5-1.5z"
          />
        </svg>
        <span>Getting his room ready…</span>
      </div>
      <header>
        <span id="badge" aria-live="polite" data-waiting="">
          <svg viewBox="0 0 58 72" aria-hidden="true">
            <path fill="#dbe9ff30" d={jar} />
            {worries.map(([x, y, size, turn, fill], i) => (
              <g key={`${x} ${y}`} data-jar="worry" style={{ "--i": i } as CSSProperties}>
                <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
                  <Crumpled fill={fill} />
                </g>
              </g>
            ))}
            <path fill="none" stroke="#e8f1ffb0" strokeWidth="2" d={jar} />
            <path stroke="#fff9" strokeWidth="3" strokeLinecap="round" d="M10 27V52" />
            <g data-jar="lid">
              <rect x="9" y="3" width="40" height="11" rx="3" fill="#c98f58" />
              <path stroke="#a56f41" strokeWidth="2" d="M9 9H49" />
            </g>
          </svg>
          <span>
            <b id="count" /> worries eaten
          </span>
        </span>
        {/* The string and the flags on it, whose pictures are part of the drawing (art/flags.mjs). */}
        <div id="flags">
          <svg viewBox="0 0 242 24" preserveAspectRatio="none" aria-hidden="true">
            <path fill="none" stroke="#e7d3ac" strokeWidth="2.5" d="M0-2Q121 24 242-2" />
          </svg>
          <a id="repo" href={site.repo} target="_blank" rel="noopener noreferrer" aria-label="See his code on GitHub" />
          <span className="bubble tip" aria-hidden="true">
            See his code on GitHub
          </span>
          <Help />
          <Hints />
          <button id="sound" aria-label="Mute sound" />
          <span className="bubble tip" aria-hidden="true">
            Mute sound
          </span>
          <Share />
        </div>
      </header>
      <h1>
        <Logo />
      </h1>
      <button id="pet" aria-label="Tap to wake him" />
      {/* What he says as he wakes and after each meal, from src/monster/hellos.json. main.ts keeps it over his head. */}
      <div aria-live="polite">
        <p id="hello" hidden />
      </div>
      {/* What is left of a worry, on its way from his mouth to the jar. main.ts moves it. */}
      <svg id="leftover" viewBox="-12 -12 24 24" aria-hidden="true">
        <Crumpled fill="#fff4dc" />
      </svg>
      <main aria-live="polite">
        <button id="wake">Tap to wake him</button>
        <section id="note" hidden>
          <label id="scrap">
            <span id="lead">I&apos;m worried about</span>
            <textarea
              rows={2}
              aria-label="Your worry"
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              maxLength={140}
              placeholder="…"
            />
            {/* What he hears, instead of the textarea while listening: the words so far and how loud they are. */}
            <span id="live" aria-hidden="true">
              <span />
            </span>
            <span id="wave" aria-hidden="true">
              {Array.from({ length: 26 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          </label>
          <output id="status" />
          <div id="tools">
            <button id="mic" aria-label="Speak your worry" aria-pressed="false">
              <svg
                width="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <rect x="9" y="2" width="6" height="13" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6" />
              </svg>
            </button>
            <button id="feed">Feed him</button>
          </div>
          <div className="hint">
            <svg width="16" viewBox="0 0 24 24" fill="none" stroke="#ffda84" strokeWidth="2.4" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3" />
            </svg>
            Just between you and him
          </div>
        </section>
        <section id="done" hidden>
          <button id="letter">
            <span id="reply" />
            <small>
              love, your Worry Monster
              <svg width="16" viewBox="0 0 24 22" aria-hidden="true">
                <path fill="#f08fa0" d="M12 21 4 13C-3 6 6 0 12 7c6-7 15-1 8 6Z" />
              </svg>
            </small>
          </button>
          <div className="hint">Tap the note when you&apos;re ready</div>
        </section>
        <section id="safe" role="alert" hidden>
          <p>
            That&apos;s too big for me to eat. Please tell a real person. I&apos;ll be right here.
            <span id="noInternet" hidden>
              {" "}
              There&apos;s no internet just now, so phone someone you trust, or your local emergency number.
            </span>
          </p>
          <div>
            <button id="back">Back</button>
            <a href="https://findahelpline.com" rel="noreferrer">
              Find a helpline
            </a>
          </div>
        </section>
      </main>
      <Keep />
      <small id="version" aria-label="App version">
        {process.env.NEXT_PUBLIC_APP_VERSION}
      </small>
      <StartMonster />
    </div>
  );
}
