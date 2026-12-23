import type { Foley } from "./cues";
import type { FoleyPlayer } from "./foley";

// The sounds of the shows. Most are recordings, with one made on the spot for when that hasn't
// loaded; the crackles and chimes always are. They all go through one volume that a show can cut short.
export function makeSynth(ctx: AudioContext, out: AudioNode, foley: FoleyPlayer) {
  let bus: GainNode | undefined, noise: AudioBuffer | undefined;
  function output() {
    if (!bus) {
      bus = ctx.createGain();
      bus.connect(out);
    }
    return bus;
  }
  function crackling() {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noise;
  }
  // Up quickly to the volume, then away to nothing.
  function envelope(at: number, attack: number, length: number, volume: number) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(volume, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(output());
    return g;
  }
  function tone(from: number, to: number, wait: number, length: number, volume: number, type: OscillatorType = "sine") {
    const at = ctx.currentTime + wait,
      o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + length);
    o.connect(envelope(at, Math.min(0.02, length / 4), length, volume));
    o.start(at);
    o.stop(at + length);
    return o;
  }
  function hiss(
    filter: BiquadFilterType,
    from: number,
    to: number,
    wait: number,
    length: number,
    volume: number,
    { attack = 0.01, q = 0.7 } = {},
  ) {
    const at = ctx.currentTime + wait,
      s = ctx.createBufferSource(),
      f = ctx.createBiquadFilter();
    s.buffer = crackling();
    s.loop = true;
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, at);
    f.frequency.exponentialRampToValueAtTime(to, at + length);
    s.connect(f).connect(envelope(at, attack, length, volume));
    s.start(at, Math.random());
    s.stop(at + length);
  }
  const rand = Math.random;
  const recorded = (name: Foley, volume: number, rate = 1) => foley.play(name, volume, rate, output());
  const sounds = {
    fire(length = 1.4) {
      if (!recorded("fire", 0.7, 1.28 / length)) hiss("lowpass", 260, 900, 0, length, 0.5, { attack: 0.16 });
      hiss("bandpass", 500, 1700, 0.03, length * 0.92, 0.12, { attack: 0.2 });
      sounds.crackle(length + 0.6);
    },
    crackle(length = 1) {
      for (let at = 0.05; at < length; at += 0.03 + rand() * 0.11)
        hiss("bandpass", 1500 + rand() * 3000, 1200, at, 0.02 + rand() * 0.025, 0.05 + rand() * 0.13, {
          attack: 0.002,
          q: 3,
        });
    },
    puff() {
      hiss("lowpass", 1400, 300, 0, 0.32, 0.3, { attack: 0.03 });
    },
    ignite() {
      if (!recorded("ignite", 0.9)) sounds.puff();
    },
    blow() {
      if (!recorded("blow", 0.8)) sounds.puff();
    },
    kettle(length = 1.6) {
      if (recorded("kettle", 0.22, 1.43 / length)) return;
      const o = tone(820, 2100, 0, length, 0.022);
      o.frequency.setTargetAtTime(700, ctx.currentTime + length * 0.9, 0.05);
      hiss("bandpass", 2600, 5200, 0, length, 0.05, { attack: length * 0.7, q: 1.5 });
    },
    boop() {
      if (recorded("boop", 0.45)) return;
      tone(520, 880, 0, 0.11, 0.2);
      tone(880, 620, 0.1, 0.12, 0.12);
    },
    squeak() {
      if (!recorded("squeak", 0.6, 0.95 + 0.1 * rand())) sounds.boop();
    },
    pop() {
      if (recorded("pop", 0.9, 0.85 + 0.4 * rand())) return;
      tone(330 + rand() * 160, 1100 + rand() * 500, 0, 0.075, 0.24);
    },
    bubbles() {
      if (!recorded("bubbles", 0.45)) sounds.pop();
    },
    toybox() {
      if (!recorded("toybox", 0.8)) sounds.boing();
    },
    boing() {
      tone(180, 420, 0, 0.1, 0.16, "triangle");
      tone(420, 240, 0.09, 0.16, 0.12, "triangle");
    },
    rocket() {
      if (recorded("rocket", 0.22, 0.92 + 0.2 * rand())) return;
      tone(520, 1500, 0, 0.75, 0.035);
      hiss("bandpass", 900, 3200, 0, 0.75, 0.05, { attack: 0.2, q: 2 });
    },
    bang() {
      if (!recorded("bang", 0.8, 0.85 + 0.3 * rand())) {
        hiss("lowpass", 520, 70, 0, 0.75, 0.42, { attack: 0.004 });
        tone(120, 42, 0, 0.4, 0.28);
      }
      for (let i = 0; i < 12; i++) hiss("highpass", 4200, 5200, 0.22 + rand() * 0.75, 0.022, 0.045, { attack: 0.002 });
    },
    boo() {
      if (recorded("ghost", 0.4)) return;
      // A wobbly "ooOOoo", more owl than ghost.
      for (const [from, to, wait, length] of [
        [300, 520, 0, 0.5],
        [520, 360, 0.42, 0.85],
      ]) {
        const o = tone(from, to, wait, length, 0.13),
          wobble = ctx.createOscillator(),
          depth = ctx.createGain();
        wobble.frequency.value = 6.5;
        depth.gain.value = 13;
        wobble.connect(depth).connect(o.frequency);
        wobble.start();
        wobble.stop(ctx.currentTime + wait + length);
      }
    },
    chimes(notes = [523, 659, 784, 1047, 1319], gap = 0.11) {
      notes.forEach((note, i) => {
        tone(note, note, i * gap, 0.95, 0.055);
        tone(note * 2, note * 2, i * gap, 0.5, 0.018);
      });
    },
    harp() {
      if (!recorded("harp", 0.5)) sounds.chimes([392, 440, 494, 587, 659, 784, 880, 1175], 0.2);
    },
    sleigh() {
      if (!recorded("sleigh", 0.6)) sounds.chimes([659, 784, 988, 1319, 1175, 988], 0.17);
    },
    musicbox() {
      if (!recorded("musicbox", 0.6)) sounds.chimes([784, 659, 523, 587, 523, 392], 0.34);
    },
    shimmer() {
      if (!recorded("shimmer", 0.5)) sounds.chimes([988, 1319, 1175], 0.13);
    },
    rumble() {
      if (recorded("liftoff", 0.7, 0.8)) return;
      hiss("lowpass", 90, 240, 0, 2.6, 0.55, { attack: 0.9 });
      tone(55, 170, 0, 2.6, 0.07, "triangle");
    },
    horn() {
      recorded("party", 0.35);
    },
    fanfare() {
      for (const [note, wait, length] of [
        [392, 0, 0.16],
        [523, 0.15, 0.16],
        [659, 0.3, 0.16],
        [784, 0.45, 0.7],
        [523, 0.45, 0.7],
      ])
        tone(note, note, wait, length, 0.06, "triangle");
    },
    // Four bars of something with a bit of a bounce to it: drum, clap, hat, bass and a stab.
    // The recording has the same two beats a second.
    disco(beats = 16, beat = 0.5) {
      if (recorded("disco", 0.5)) return;
      const bass = [110, 110, 130.8, 146.8, 87.3, 87.3, 98, 110],
        chords = [
          [440, 523.3, 659.3],
          [349.2, 440, 523.3],
        ];
      for (let i = 0; i < beats; i++) {
        const at = i * beat;
        tone(150, 45, at, 0.2, 0.36);
        if (i % 2) hiss("bandpass", 1700, 1500, at, 0.13, 0.17, { attack: 0.003, q: 0.8 });
        hiss("highpass", 7500, 7500, at + beat / 2, 0.06, 0.07, { attack: 0.002 });
        const note = bass[Math.floor(i / 2) % bass.length];
        tone(note, note, at, 0.18, 0.13, "triangle");
        tone(note * 2, note * 2, at + beat / 2, 0.15, 0.11, "triangle");
        if (i % 2) for (const n of chords[Math.floor(i / 8) % 2]) tone(n, n, at + beat / 2, 0.13, 0.028, "sawtooth");
      }
    },
  };
  return {
    ...sounds,
    /** Fade out whatever is still playing. */
    hush() {
      const old = bus;
      bus = undefined;
      if (!old) return;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      setTimeout(() => old.disconnect(), 900);
    },
  };
}
export type Synth = ReturnType<typeof makeSynth>;
