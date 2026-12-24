// How the room feels the music: listens to the low notes of whatever is playing, and gives a gentle
// pulse from 0 to 1 that rises with each one and sinks away after it.
import { approach, clamp } from "./motion";

/** From how loud the low notes are, frame by frame. Quiet passages give small pulses, not none. */
export function follower() {
  let loudest = 0.02,
    pulse = 0;
  return (level: number, dt: number) => {
    // It gets used to a quieter tune, but only over half a minute.
    loudest = Math.max(level, approach(loudest, 0.02, 0.03, dt));
    const target = clamp((level / loudest - 0.25) / 0.6);
    pulse = approach(pulse, target, target > pulse ? 16 : 4.5, dt);
    return pulse;
  };
}

export function makeEar(ctx: AudioContext) {
  const input = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 150 }),
    // The lights change with what is heard, which on wireless headphones is a good while after it is played.
    late = new DelayNode(ctx, { maxDelayTime: 0.6 }),
    // Long enough to miss nothing between two frames of a slow device.
    analyser = new AnalyserNode(ctx, { fftSize: 2048 }),
    wave = new Float32Array(analyser.fftSize),
    follow = follower();
  input.connect(late).connect(analyser);
  return {
    input,
    /** Call it once a frame. `on` is false when nobody can hear it, or when he should be left in peace. */
    hear(dt: number, on: boolean) {
      if (!on || ctx.state !== "running") return follow(0, dt);
      late.delayTime.value = Math.min(0.6, ctx.outputLatency || 0);
      analyser.getFloatTimeDomainData(wave);
      return follow(Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length), dt);
    },
  };
}
