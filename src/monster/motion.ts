// Movement helpers with no knowledge of the character. All of them take real
// seconds, so a 120 Hz phone and a struggling laptop play the same moves.
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (x: number, lo = 0, hi = 1) => {
  const k = clamp((x - lo) / (hi - lo));
  return k * k * (3 - 2 * k);
};
// Rise over `up`, hold, then fall over `down`, all inside [start, end].
export const hold = (t: number, start: number, end: number, up = 0.25, down = up) =>
  smooth(t, start, start + up) * (1 - smooth(t, end - down, end));
export const approach = (value: number, target: number, rate: number, dt: number) =>
  target + (value - target) * Math.exp(-rate * dt);

// A damped spring solved exactly, so any frame length is stable. `hz` is how
// quickly it answers, `damping` below 1 lets it overshoot and settle.
export type Spring = ReturnType<typeof spring>;
export function spring(hz: number, damping = 1, value = 0) {
  const w = 2 * Math.PI * hz,
    z = Math.min(damping, 0.9995),
    wd = w * Math.sqrt(1 - z * z);
  return {
    x: value,
    v: 0,
    kick(velocity: number) {
      this.v += velocity;
    },
    set(target: number) {
      this.x = target;
      this.v = 0;
      return target;
    },
    to(target: number, dt: number) {
      const d = this.x - target,
        e = Math.exp(-z * w * dt),
        c = Math.cos(wd * dt),
        s = Math.sin(wd * dt) / wd;
      this.x = target + e * (d * c + (this.v + z * w * d) * s);
      this.v = e * (this.v * c - (z * w * this.v + w * w * d) * s);
      return this.x;
    },
  };
}

// Smooth wandering value in [-1, 1] that never visibly repeats.
export const drift = (t: number, seed = 0) =>
  (Math.sin(t * 0.83 + seed * 1.7) + Math.sin(t * 1.37 + seed * 4.1) * 0.7 + Math.sin(t * 2.21 + seed * 2.9) * 0.4) /
  2.1;

// Irregular blinking: 2 to 6 seconds apart, now and then a quick double.
export function blinker(random = Math.random) {
  let next = 1.6,
    began = -9,
    length = 0.2;
  return (t: number) => {
    if (t >= next) {
      began = t;
      length = 0.17 + random() * 0.07;
      next = t + (random() < 0.16 ? 0.3 : 2.1 + random() * 3.8);
    }
    const f = (t - began) / length;
    if (f < 0 || f > 1) return 0;
    // Lids drop faster than they lift.
    return f < 0.36 ? smooth(f / 0.36) : 1 - smooth((f - 0.36) / 0.64);
  };
}

const RATE = 60;
export type Track = { jaw: Float32Array; hiss: Float32Array; duration: number };
// Mouth track for a recorded reply. Loudness opens the jaw; hissing sounds
// (many zero crossings) keep the teeth together and pull the lips wide.
export function mouthTrack(samples: Float32Array, sampleRate: number): Track {
  const hop = Math.round(sampleRate / RATE),
    n = Math.ceil(samples.length / hop);
  const jaw = new Float32Array(n),
    hiss = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = i * hop,
      b = Math.min(samples.length, a + hop * 2);
    let sum = 0,
      flips = 0;
    for (let j = a + 1; j < b; j++) {
      sum += samples[j] * samples[j];
      if (samples[j] >= 0 !== samples[j - 1] >= 0) flips++;
    }
    jaw[i] = Math.sqrt(sum / Math.max(1, b - a));
    hiss[i] = ((flips / Math.max(1, b - a)) * sampleRate) / 2;
    peak = Math.max(peak, jaw[i]);
  }
  for (let i = 0; i < n; i++) {
    const loud = peak ? clamp((jaw[i] / peak - 0.05) / 0.75) : 0;
    hiss[i] = smooth(hiss[i], 1800, 4200);
    jaw[i] = Math.pow(loud, 0.62) * (1 - 0.72 * hiss[i]);
  }
  return { jaw, hiss, duration: samples.length / sampleRate };
}
const sample = (a: Float32Array, f: number) => {
  const i = Math.floor(f);
  if (i < 0 || i >= a.length) return 0;
  return mix(a[i], a[Math.min(a.length - 1, i + 1)], f - i);
};
// Read a hair ahead: lips lead the sound they make.
export function speech(track: Track | null, t: number) {
  if (!track || t < 0 || t > track.duration) return { jaw: 0, hiss: 0 };
  const f = (t + 0.045) * RATE;
  return { jaw: sample(track.jaw, f), hiss: sample(track.hiss, f) };
}
// When each word is said, in seconds from the start: words get a share of the time he is making a sound
// by their length, so his pauses fall between them.
export function wordTimes(words: string[], { jaw }: Track): number[] {
  const letters = words.map((word) => word.replace(/[^\p{L}\p{N}]/gu, "").length || 1),
    all = letters.reduce((a, b) => a + b, 0),
    voiced = jaw.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
  let frame = 0,
    heard = 0,
    before = 0;
  return letters.map((count) => {
    const due = (before / all) * voiced;
    before += count;
    while (frame < jaw.length - 1 && (jaw[frame] <= 0 || heard < due)) if (jaw[frame++] > 0) heard++;
    return frame / RATE;
  });
}
// Stand-in when a recording has not loaded: soft syllables, a few per second.
export function babble(duration: number): Track {
  const n = Math.ceil(duration * RATE),
    jaw = new Float32Array(n),
    hiss = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    jaw[i] =
      0.7 *
      Math.sin(t * 13.5) ** 2 *
      (0.6 + 0.4 * Math.sin(t * 3.7)) *
      smooth(t, 0, 0.1) *
      (1 - smooth(t, duration - 0.3, duration));
  }
  return { jaw, hiss, duration };
}
