// Which recorded sound goes with which moment of each of his moves (see idle.ts).
// The recordings are in public/audio/fx/, made by art/sounds.py.
import { lasts, type Gesture } from "./idle";

// prettier-ignore
export const foley = [
  // Him
  "yawn", "snore", "sneeze", "sniff", "hum", "kiss", "gasp", "ooh", "hiccup", "purr", "cheer", "roar", "blow",
  // What he does, and what he plays with
  "steps", "plop", "whoosh", "rustle", "tada", "pop", "bubbles", "ting", "shimmer", "flutter", "boop", "squeak", "toybox",
  // The shows
  "fire", "ignite", "kettle", "ghost", "rocket", "bang", "liftoff", "party", "harp", "sleigh", "musicbox", "disco",
] as const;
export type Foley = (typeof foley)[number];
/** When in the move, which sound, how loud next to the others, and how fast (which also raises it). */
export type SoundCue = readonly [at: number, name: Foley, volume: number, rate?: number];

export const cues: Record<Exclude<Gesture, "snuff">, readonly SoundCue[]> = {
  twirl: [
    [1.3, "whoosh", 0.7, 0.8],
    [1.7, "steps", 0.4],
    [3.1, "steps", 0.4, 1.06],
    [4.45, "whoosh", 0.8, 1.15],
    [5.46, "tada", 0.6],
    [7.72, "plop", 0.7],
  ],
  stand: [
    [1.2, "steps", 0.5],
    [2.05, "steps", 0.4, 1.1],
    [3.62, "plop", 0.8],
  ],
  rub: [
    [0.5, "rustle", 0.35, 1.2],
    [1.6, "rustle", 0.3, 1.3],
  ],
  adjust: [
    [0.25, "rustle", 0.8],
    [1.4, "rustle", 0.7, 1.12],
  ],
  yawn: [[0.45, "yawn", 0.55]],
  // It draws breath first: the "choo" comes a third of a second in.
  sneeze: [[0.9, "sneeze", 0.7]],
  toes: [
    [0.35, "boop", 0.2, 1.2],
    [1.05, "boop", 0.2, 1.35],
    [1.75, "boop", 0.2, 1.5],
  ],
  satchel: [
    [0.05, "rustle", 0.6],
    [0.3, "shimmer", 0.45],
    [0.7, "ooh", 0.35, 1.05],
  ],
  doze: [
    [0.8, "snore", 0.4],
    [2.2, "gasp", 0.55],
  ],
  feather: [[2.34, "blow", 0.7]],
  // The smack is at the end of the recording.
  kiss: [[0.54, "kiss", 1]],
  comet: [
    [0.05, "shimmer", 0.5, 0.9],
    [0.35, "ooh", 0.4],
  ],
  listen: [
    [0.45, "ting", 0.35, 0.9],
    [1.5, "ting", 0.35, 1.06],
  ],
  hum: [[0.1, "hum", 0.5]],
  candles: [
    [0.28, "ignite", 0.8],
    [0.65, "ooh", 0.35, 1.1],
    [2.94, "blow", 0.8],
  ],
  hiccup: [
    [0.36, "hiccup", 0.9],
    [1.21, "hiccup", 0.9, 1.1],
  ],
  firefly: [
    [0.15, "flutter", 0.45, 1.3],
    [1.4, "ting", 0.4, 1.12],
    [2.8, "flutter", 0.45, 1.3],
  ],
  bubble: [
    [0.62, "blow", 0.45, 0.8],
    [3.2, "pop", 1],
  ],
  // One for each star as it goes up.
  juggle: [
    [0.45, "ting", 0.35, 0.79],
    [0.95, "ting", 0.35, 0.89],
    [1.45, "ting", 0.35, 1],
    [1.95, "ting", 0.35, 0.89],
    [2.45, "ting", 0.35, 1],
    [2.95, "ting", 0.4, 1.19],
  ],
  dance: [
    [0.6, "steps", 0.4],
    [5.5, "plop", 0.7],
  ],
  disco: [
    [0.6, "steps", 0.4],
    [3.7, "plop", 0.7],
  ],
  peekaboo: [[1.85, "cheer", 0.6, 1.08]],
  tip: [[0.35, "rustle", 0.6, 1.25]],
  stretch: [[0.3, "yawn", 0.35, 1.35]],
  curious: [
    [0.25, "sniff", 0.6],
    [1.1, "ooh", 0.4, 1.12],
  ],
  wave: [[0.35, "cheer", 0.45, 0.94]],
  roar: [[0.28, "roar", 0.8]],
  startle: [[0.01, "gasp", 0.7]],
  cheer: [[0.08, "cheer", 0.6]],
  float: [[0.4, "ooh", 0.5, 0.9]],
  catch: [[2.05, "ting", 0.6, 1.06]],
  hug: [[0.5, "purr", 0.9]],
};

/** A cue this late, after a hidden tab say, is better missed. */
const LATE = 0.25;
/** Call it every frame with what he is doing. Gives the sounds that are due, and whether he broke off half way. */
export function cueClock() {
  let last: Gesture | null = null,
    reached = -1;
  return (name: Gesture | null, t: number): { due: readonly SoundCue[]; cut: boolean } => {
    // The same move again, or its middle going round once more, starts from there.
    const fresh = name !== last || t < reached;
    const cut = last !== null && name !== last && reached < lasts(last) - 0.5;
    const from = fresh ? t - 0.05 : reached;
    last = name;
    reached = t;
    const all: readonly SoundCue[] = name && name !== "snuff" ? cues[name] : [];
    return { due: all.filter(([at]) => at > from && at <= t && t - at <= LATE), cut };
  };
}
