"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { asset } from "@/lib/asset";
import { danger } from "@/monster/danger";
import replies from "@/monster/replies.json";

// The films of him, made by art/unreal/. Each starts in the pose the last one ends in. "still" is the
// moment to hold, in seconds, for people who have asked for less motion.
const clips = {
  sleep: { still: 0 },
  wake: { still: 0 },
  idle: { still: 0 },
  eat: { still: 3.4 },
};
type Clip = keyof typeof clips;
// When each sound comes in a film, in seconds.
const sounds: Partial<Record<Clip, [number, string][]>> = {
  wake: [[0.2, "fx/yawn"]],
  eat: [
    [0, "crumple"],
    [1.3, "chew"],
    [2.55, "gulp"],
    [2.95, "giggle"],
  ],
};

const button =
  "cursor-pointer rounded-full bg-[#ffdb88] font-display font-semibold text-[#442745] shadow-[inset_0_2px_#fff8,0_5px_#c78752,0_9px_20px_#15092366] active:translate-y-[3px]";
const chip =
  "flex h-11 cursor-pointer items-center rounded-full border border-white/25 bg-[#16182fb3] px-4 text-sm backdrop-blur-sm";
const paper = "rounded-[20px] bg-[#fff9e9] text-[#422f52] shadow-[0_6px_24px_#190c2355]";

export function RealisticMonster() {
  const [state, setState] = useState<"sleep" | "busy" | "idle" | "happy" | "safe">("sleep");
  const [reply, setReply] = useState(0);
  const [muted, setMuted] = useState(false);
  const films = useRef<Partial<Record<Clip, HTMLVideoElement | null>>>({});
  const front = useRef(0);
  const audio = useRef<{ ctx: AudioContext; out: GainNode }>(null);

  // Brings a film to the front, over the last one, and resolves when it has played.
  async function show(clip: Clip) {
    const film = films.current[clip]!;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    film.currentTime = still ? clips[clip].still : 0;
    film.style.zIndex = String(++front.current);
    if (still) return new Promise((done) => setTimeout(done, clip === "eat" ? 2500 : 0));
    film.animate([{ opacity: 0 }, { opacity: 1 }], 160);
    film.play().catch(() => {});
    for (const other of Object.values(films.current)) if (other !== film) setTimeout(() => other?.pause(), 200);
    if (film.loop) return;
    // A film that won't play mustn't leave him stuck.
    await new Promise((done) => {
      film.addEventListener("ended", done, { once: true });
      setTimeout(done, 9000);
    });
  }

  useEffect(() => {
    void show("sleep");
  }, []);

  async function play(name: string, after = 0) {
    if (!audio.current) return;
    const { ctx, out } = audio.current;
    const at = ctx.currentTime + after;
    try {
      const response = await fetch(asset(`/audio/${name}.mp3`));
      const source = ctx.createBufferSource();
      source.buffer = await ctx.decodeAudioData(await response.arrayBuffer());
      source.connect(out);
      source.start(Math.max(at, ctx.currentTime));
    } catch {
      // He is fine without sound.
    }
  }

  async function act(clip: "wake" | "eat") {
    setState("busy");
    for (const [after, name] of sounds[clip] ?? []) void play(name, after);
    await show(clip);
    void show("idle");
  }

  async function wake() {
    // Browsers allow sound only from a tap.
    const ctx = new AudioContext();
    const out = ctx.createGain();
    out.gain.value = muted ? 0 : 1;
    out.connect(ctx.destination);
    audio.current = { ctx, out };
    await act("wake");
    setState("idle");
  }

  // The words stay here: they are checked, never sent, and gone with the note.
  async function feed(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const worry = String(new FormData(event.currentTarget).get("worry")).trim();
    if (!worry) return;
    if (danger(worry)) return setState("safe");
    const next = (reply + 1 + Math.floor(Math.random() * (replies.length - 1))) % replies.length;
    setReply(next);
    await act("eat");
    setState("happy");
    void play(`reply-${String(next + 1).padStart(2, "0")}`);
  }

  function toggleSound() {
    if (audio.current) audio.current.out.gain.value = muted ? 1 : 0;
    setMuted(!muted);
  }

  return (
    <div
      data-state={state}
      className="relative isolate h-dvh min-h-[520px] overflow-hidden bg-[#0c1330] font-sans font-bold text-[#fff9e7] [--stage:max(100vw,100dvh,520px)]"
    >
      {/* The room, square, big enough to fill the window, and set so that he is always in view. */}
      <div className="absolute top-[calc((max(100dvh,520px)-var(--stage))*0.74)] left-[calc(50%-var(--stage)/2)] -z-10 size-(--stage)">
        <Image src={asset("/img/unreal/room.webp")} alt="" fill sizes="max(100vw, 100dvh)" preload />
        {/* Only this part of the room moves. The same numbers are PATCH in art/unreal/poses.py. */}
        <div className="absolute inset-x-1/4 top-[30%] bottom-[20%] isolate mask-y-from-94% mask-x-from-94%">
          {(Object.keys(clips) as Clip[]).map((clip) => (
            <video
              key={clip}
              ref={(film) => {
                films.current[clip] = film;
              }}
              className="absolute inset-0 size-full"
              loop={clip === "sleep" || clip === "idle"}
              muted
              playsInline
              preload="auto"
              aria-hidden
            >
              <source src={asset(`/img/unreal/${clip}.webm`)} type="video/webm" />
              <source src={asset(`/img/unreal/${clip}.mp4`)} type="video/mp4" />
            </video>
          ))}
        </div>
      </div>
      <div className="absolute inset-0 -z-10 bg-linear-to-b from-[#07102c99] via-transparent via-25% to-transparent" />

      <header className="flex items-start gap-2 px-[4vw] py-4">
        <h1 className="mr-auto font-display text-xl leading-tight font-semibold drop-shadow-[0_1px_4px_#120a22]">
          Worry Monster
          <span className="block text-sm text-[#ffda84]">Realistic mockup</span>
        </h1>
        <button className={chip} onClick={toggleSound} aria-pressed={muted}>
          {muted ? "Sound off" : "Sound on"}
        </button>
        <button className={chip} popoverTarget="about">
          About
        </button>
      </header>
      <div
        id="about"
        popover="auto"
        className={`${paper} m-auto w-[min(92vw,440px)] p-6 leading-snug backdrop:bg-[#0c1330aa]`}
      >
        <h2 className="mb-2 font-display text-xl font-semibold">About this mockup</h2>
        <p className="mb-3">
          This shows the look, but it wasn&apos;t made in Unreal Engine. He is a real 3D model, with every hair modelled
          and lit, drawn ahead of time in Blender and played back as short films.
        </p>
        <p className="mb-3">
          In Unreal Engine 5.9 he would be drawn live, so he could look at you and move freely. Running it inside a web
          page is new and still experimental, and fur like this may not work there yet. The other way is to stream him
          from rented computers, which costs money for every minute somebody visits.
        </p>
        <p className="mb-4">Your words stay on this page, and worries here don&apos;t count towards the total.</p>
        <div className="flex items-center justify-between gap-3">
          {/* A whole new page, as the scene there starts only once, when its code loads. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="underline underline-offset-3">
            See today&apos;s version
          </a>
          <button className={`${button} px-6 py-2.5`} popoverTarget="about" popoverTargetAction="hide">
            Close
          </button>
        </div>
      </div>

      {state === "sleep" && (
        <button
          className="absolute top-[22%] left-1/2 h-1/2 w-[min(80vw,60dvh)] -translate-x-1/2 cursor-pointer"
          onClick={wake}
          tabIndex={-1}
          aria-hidden
        />
      )}
      <main
        aria-live="polite"
        className="absolute bottom-[max(4%,env(safe-area-inset-bottom))] left-1/2 w-[min(92%,440px)] -translate-x-1/2 text-center"
      >
        {state === "sleep" && (
          <button className={`${button} px-9 py-4 text-[23px]`} onClick={wake}>
            Tap to wake him
          </button>
        )}
        {state === "idle" && (
          <form onSubmit={feed} className={`${paper} flex items-center gap-2 p-3`}>
            <input
              name="worry"
              aria-label="Your worry"
              autoComplete="off"
              spellCheck={false}
              maxLength={140}
              placeholder="What's bothering you?"
              className="min-w-0 flex-1 bg-transparent px-2 text-lg outline-none placeholder:text-[#757575]"
            />
            <button className={`${button} h-12 shrink-0 px-5 text-lg`}>Feed him</button>
          </form>
        )}
        {state === "happy" && (
          <>
            <p className={`${paper} mb-3 p-4 text-lg leading-6`}>{replies[reply]}</p>
            <button className={`${button} px-7 py-3 text-lg`} onClick={() => setState("idle")}>
              Another worry
            </button>
          </>
        )}
        {state === "safe" && (
          <div role="alert" className={`${paper} p-4 text-lg leading-6`}>
            This one&apos;s too important for a monster. Please talk to a real person,
            <br />
            <a href="https://findahelpline.com" rel="noreferrer" className="underline underline-offset-3">
              Find a helpline
            </a>
            <br />
            <button className={`${button} mt-3 px-7 py-3`} onClick={() => setState("idle")}>
              Back
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
