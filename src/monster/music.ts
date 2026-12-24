// The lullaby while he sleeps, and his own theme once he is up.
// Both were cut by art/loop.py, which is where the loop points come from.
import { asset } from "@/lib/asset";
export const tunes = {
  sleep: { from: 5, to: 45 },
  awake: { from: 26.4, to: 84 },
} as const;
/** His theme in seconds: how far apart its beats are, and where the first one falls. The loop is 96 beats exactly. */
export const theme = { beat: 0.6, first: 0.035 };
export type Tune = keyof typeof tunes;
/** Under everything else; under his voice; and out of the way of a show with a tune of its own. */
export const levels = { normal: 0.17, talking: 0.1, show: 0.012 };

export function makeMusic(ctx: AudioContext, out: AudioNode, ear: AudioNode) {
  const buffers: Partial<Record<Tune, AudioBuffer>> = {};
  let wanted: Tune | null = null,
    level: number = levels.normal,
    now: { tune: Tune; source: AudioBufferSourceNode; gain: GainNode; began: number } | null = null;
  function follow() {
    if (!wanted || now?.tune === wanted) return;
    const buffer = buffers[wanted];
    // Until the next one has loaded, the last one carries on.
    if (!buffer) return;
    const at = ctx.currentTime,
      source = ctx.createBufferSource(),
      gain = ctx.createGain();
    if (now) {
      now.gain.gain.setTargetAtTime(0, at, 0.5);
      now.source.stop(at + 3);
      // He never goes back to sleep, and a minute of music is a lot of memory.
      delete buffers[now.tune];
    }
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = tunes[wanted].from;
    source.loopEnd = tunes[wanted].to;
    gain.gain.setValueAtTime(0, at);
    gain.gain.setTargetAtTime(level, at, 0.35);
    source.connect(gain).connect(out);
    // At its full volume, however softly it is playing.
    source.connect(ear);
    source.start(at);
    now = { tune: wanted, source, gain, began: at };
  }
  return {
    async load(tune: Tune) {
      if (tune === "sleep" && wanted === "awake") return;
      try {
        const response = await fetch(asset(`/audio/music-${tune}.mp3`));
        if (!response.ok) return;
        buffers[tune] = await ctx.decodeAudioData(await response.arrayBuffer());
        follow();
      } catch {}
    },
    play(tune: Tune) {
      wanted = tune;
      follow();
    },
    /** How many beats of his theme have been heard, or null while there is no beat to keep to. */
    beat() {
      if (now?.tune !== "awake" || ctx.state !== "running") return null;
      return (ctx.currentTime - (ctx.outputLatency || 0) - now.began - theme.first) / theme.beat;
    },
    volume(next: number) {
      if (next === level) return;
      level = next;
      now?.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.35);
    },
  };
}
