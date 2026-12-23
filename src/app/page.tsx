import Image from "next/image";
import { preload } from "react-dom";
import { Help } from "@/components/help";
import { Share } from "@/components/share";
import { StartMonster } from "@/components/start-monster";
import { site } from "@/lib/site";

// What the scene draws, fetched before its code arrives.
const art = ["/img/room", "/img/floor", "/rig/atlas", "/rig/shape", "/rig/aux"];

// Everything on the page, asleep and loading. src/monster/main.ts takes over from here: it draws the
// room behind this markup and switches the sections by changing data-state on #app.
export default function Home() {
  // The scene's texture loader asks for its pictures with CORS on, so those have to match to be reused.
  for (const name of art)
    preload(name + ".webp", { as: "image", crossOrigin: name.startsWith("/rig") ? "anonymous" : undefined });
  preload("/rig/fur.bin", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <div id="app" data-state="sleep" data-loading="">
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
          <b id="count" /> Worries eaten
        </span>
        <Help />
        <button id="sound" aria-label="Mute sound">
          <svg
            viewBox="0 0 24 24"
            width="23"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M11 4 5 9H2v6h3l6 5z" />
            <path id="waves" d="M15 8q4 4 0 8M18 5q7 7 0 14" />
          </svg>
        </button>
        <Share />
      </header>
      <h1>
        <Image
          src="/img/logo.webp"
          alt={site.name}
          width={1493}
          height={640}
          sizes="(max-width: 700px) 99vw, 690px"
          preload
        />
      </h1>
      <button id="pet" aria-label="Tap to wake him" />
      <main aria-live="polite">
        <button id="wake">Tap to wake him</button>
        <section id="note" hidden>
          <textarea
            rows={1}
            aria-label="Your worry"
            autoComplete="off"
            spellCheck={false}
            autoCorrect="off"
            maxLength={140}
            placeholder="What's bothering you?"
          />
          <button id="mic" aria-label="Speak your worry" aria-pressed="false">
            <svg width="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <rect x="9" y="2" width="6" height="13" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6" />
            </svg>
          </button>
          <output id="status" />
          <button id="feed">Feed him</button>
        </section>
        <section id="done" hidden>
          <p />
        </section>
        <section id="safe" role="alert" hidden>
          This one&apos;s too important for a monster. Please talk to a real person,
          <br />
          <a href="https://findahelpline.com" rel="noreferrer">
            Find a helpline
          </a>
          <br />
          <button id="back">Back</button>
        </section>
      </main>
      <small id="version" aria-label="App version">
        {process.env.NEXT_PUBLIC_APP_VERSION}
      </small>
      <StartMonster />
    </div>
  );
}
