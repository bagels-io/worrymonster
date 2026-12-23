import { asset } from "@/lib/asset";
import { foley, type Foley } from "./cues";

/** The recorded effects. They load after the page is up, and until then there is just no sound. */
export function makeFoley(ctx: AudioContext, out: AudioNode) {
  const buffers: Partial<Record<Foley, AudioBuffer>> = {};
  let bus: GainNode | undefined;
  return {
    load: () =>
      Promise.allSettled(
        foley.map(async (name) => {
          const response = await fetch(asset(`/audio/fx/${name}.mp3`));
          if (response.ok) buffers[name] = await ctx.decodeAudioData(await response.arrayBuffer());
        }),
      ),
    /** Says whether there was anything to play. `to` is for sounds that end with a show (see synth.ts). */
    play(name: Foley, volume = 1, rate = 1, to?: AudioNode) {
      const buffer = buffers[name];
      if (!buffer) return false;
      if (!bus) {
        bus = ctx.createGain();
        bus.connect(out);
      }
      const s = ctx.createBufferSource(),
        g = ctx.createGain();
      s.buffer = buffer;
      s.playbackRate.value = rate;
      g.gain.value = volume;
      s.connect(g).connect(to ?? bus);
      s.start();
      return true;
    },
    /** He broke off what he was doing, so its sounds fade too. */
    hush() {
      const old = bus;
      bus = undefined;
      if (!old) return;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      setTimeout(() => old.disconnect(), 600);
    },
  };
}
export type FoleyPlayer = ReturnType<typeof makeFoley>;
