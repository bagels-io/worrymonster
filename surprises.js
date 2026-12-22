// Exhaust every choice before reshuffling. Avoid a repeat across the seam.
export function shuffleBag(items) {
  let remaining = [],
    previous;
  return () => {
    if (!remaining.length) remaining = [...items];
    let i = Math.floor(Math.random() * remaining.length);
    if (remaining[i] === previous && remaining.length > 1)
      i = (i + 1) % remaining.length;
    previous = remaining.splice(i, 1)[0];
    return previous;
  };
}
export const tickles = ["squeak", "sway", "hiccups", "flap", "shy"];
export const meals = ["bank", "zigzag", "lob", "bounce", "swoop"];
export const bursts = ["fountain", "heart", "spiral", "halo"];
const clamp = (x) => Math.min(1, Math.max(0, x));
export const pulse = (t, d) =>
  t < 0 || t > d ? 0 : Math.sin((Math.PI * t) / d) ** 2;

// Horizontal and vertical offsets in body lengths. The eyes and paws follow
// the same trajectory as the note, including the final turn into the mouth.
export function flight(style, f, side) {
  const arc = Math.sin(Math.PI * f),
    turn = arc * clamp((0.94 - f) / 0.29);
  switch (style) {
    case "zigzag":
      return [side * 0.33 * turn * Math.cos(1.45 * Math.PI * f), 0.17 * turn];
    case "lob":
      return [-side * 0.27 * turn, 0.45 * turn];
    case "bounce":
      return [
        side * 0.38 * turn,
        0.23 * Math.abs(Math.sin(2 * Math.PI * f)) * turn,
      ];
    case "swoop":
      return [-side * 0.39 * turn * turn, 0.3 * turn * turn];
    default:
      return [side * 0.37 * turn, 0.26 * turn];
  }
}
export function chewPhase(style, u) {
  const p = clamp((u - 1.4) / 1.8);
  const speed =
    { bank: 0, zigzag: 0.55, lob: -0.5, bounce: 0.34, swoop: -0.3 }[style] ?? 0;
  return 5 * (p + speed * p * (1 - p));
}

// A visitor flies in from the satchel, pauses by the hat and spirals away.
export function visitor(age) {
  if (age < 0 || age >= 4) return null;
  const t = clamp(age / 1.8),
    exit = clamp((age - 2.8) / 1.2);
  const x =
    -0.27 +
    0.36 * t -
    0.34 * Math.sin(Math.PI * t) +
    0.58 * exit +
    0.04 * Math.sin(age * 7);
  const y = 0.29 + 0.77 * t + 0.07 * Math.sin(age * 5) + 0.28 * exit;
  return { x, y, scale: Math.min(1, age * 5, (4 - age) * 3) };
}
