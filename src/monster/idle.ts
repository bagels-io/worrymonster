import { pulse, shuffleBag } from "./surprises";
export const gestures = [
  "stand",
  "rub",
  "adjust",
  "yawn",
  "sneeze",
  "toes",
  "satchel",
  "doze",
  "feather",
  "kiss",
  "comet",
  "listen",
  "hum",
] as const;
export type Gesture = (typeof gestures)[number] | "tip" | "stretch" | "curious" | "wave";
export type Face = "sleep" | "idle" | "open" | "chew" | "burp" | "happy" | "laugh" | "yawn";
export type Prop = { symbol: string; x: number; y: number; size: number; opacity: number; rotation: number };
export const chooseIdle = () => shuffleBag<Gesture>([...gestures, "tip", "stretch", "curious", "wave"]);
export function sleepYawnClock(random = Math.random) {
  let next: number | undefined, started: number | undefined;
  return (enabled: boolean, time: number) => {
    if (!enabled) {
      next = started = undefined;
      return null;
    }
    next ??= time + 6 + random() * 6;
    if (time >= next) {
      started = time;
      next = time + 22 + random() * 20;
    }
    return started !== undefined && time - started < 4 ? time - started : null;
  };
}

export function gesture(name: Gesture | null, t: number) {
  const pose = {
    stand: 0,
    brace: 0,
    rub: 0,
    yawn: 0,
    bag: 0,
    tilt: 0,
    nod: 0,
    lift: 0,
    ear: 0,
    hat: 0,
    arm: 0,
    toes: 0,
    wind: 0,
    props: [] as Prop[],
    face: undefined as Face | undefined,
  };
  if (t < 0 || t > 4) return pose;
  const wave = (start: number, duration: number) => pulse(t - start, duration);
  const prop = (symbol: string, x: number, y: number, size: number, opacity = 1, rotation = 0) =>
    pose.props.push({ symbol, x, y, size, opacity, rotation });
  const arc = wave(0, 3),
    s = Math.sin(t * 7);
  switch (name) {
    case "stand": {
      const rise = Math.min(1, Math.max(0, (t - 0.38) / 0.81), Math.max(0, (3.96 - t) / 0.78));
      pose.brace = wave(0, 0.96) + wave(3.04, 0.96);
      pose.stand = rise * rise * (3 - 2 * rise);
      pose.nod = 0.18 * wave(0, 1) - 0.12 * wave(1, 1.9);
      pose.tilt = 0.09 * wave(1.6, 1.65);
      pose.lift = -39 * wave(0, 0.95) - 28 * wave(3.08, 0.92);
      pose.arm = 0.47 * wave(0.63, 0.73) + 0.06 * pose.stand + 0.44 * wave(2.7, 0.68);
      pose.bag = 0.48 * (wave(0.42, 0.7) - wave(1, 0.6));
      break;
    }
    case "rub": {
      const reach = Math.max(0, Math.min(1, t / 0.85, (3.35 - t) / 0.87));
      pose.rub = reach * reach * (3 - 2 * reach);
      pose.tilt = 0.065 * Math.sin(t * 5) * pose.rub;
      pose.nod = 0.09 * pose.rub;
      if (t > 0.42 && t < 3.14) pose.face = "sleep";
      break;
    }
    case "adjust":
      pose.bag = wave(0.22, 1.16) + 0.78 * wave(1.35, 0.98) - 0.29 * wave(2.21, 0.51);
      pose.nod = 0.14 * arc;
      pose.tilt = 0.11 * arc;
      break;
    case "yawn": {
      const inhale = wave(0, 1.15);
      const wide = wave(0.32, 2.95);
      const settle = wave(2.8, 1.13);
      pose.yawn = wide;
      pose.nod = 0.06 * inhale - 0.22 * wide + 0.05 * settle;
      pose.arm = 1.84 * wide + 0.14 * inhale;
      pose.lift = 18 * wide - 8 * settle;
      pose.ear = -0.32 * wide + 0.48 * settle;
      pose.hat = 0.2 * settle;
      pose.wind = 0.6 * wave(2, 1.55);
      if (t > 0.18 && t < 3.6) pose.face = wide > 0.22 ? "yawn" : "sleep";
      break;
    }
    case "sneeze": {
      const inhale = wave(0, 1.25),
        achoo = wave(1, 0.5);
      pose.nod = -0.19 * inhale + 0.24 * achoo;
      pose.hat = achoo;
      pose.wind = achoo * 2;
      pose.arm = achoo * 0.9;
      if (inhale > 0.2 || achoo > 0.1) pose.face = achoo > 0.1 ? "laugh" : "chew";
      for (let i = 0; i < 7; i++) {
        const f = (t - 1.18 - i * 0.035) / 0.68;
        if (f > 0 && f < 1)
          prop("✧", (i - 3) * 0.14 * f, 0.53 + 0.17 * Math.sin(i) * f - 0.2 * f * f, 0.066, 1 - f, f * 3);
      }
      break;
    }
    case "toes":
      pose.toes = arc * Math.sin(t * 11);
      pose.tilt = pose.toes * 0.07;
      pose.nod = 0.1 * arc;
      break;
    case "satchel":
      pose.tilt = arc * 0.18;
      pose.nod = arc * 0.12;
      for (let i = 0; i < 4; i++) {
        const f = (t - i * 0.32) / 1.75;
        if (f > 0 && f < 1)
          prop(
            "✦",
            -0.26 - 0.18 * Math.sin(f * 3) + 0.04 * Math.sin(i + f * 9),
            0.29 + 0.62 * f,
            0.085 * Math.sin(Math.PI * f),
            1,
            f * 2,
          );
      }
      break;
    case "doze": {
      const dip = wave(0, 3.5),
        startle = wave(2.15, 0.6);
      pose.lift = -20 * dip + 33 * startle;
      pose.arm = 1.58 * startle;
      pose.tilt = -0.2 * dip;
      if (t < 2.28 && dip > 0.24) pose.face = "sleep";
      if (startle > 0.28) pose.face = "burp";
      break;
    }
    case "feather": {
      const f = Math.min(1, t / 2.4),
        puff = wave(2.35, 0.65);
      pose.nod = -0.11 * arc;
      pose.ear = puff;
      pose.wind = puff;
      if (puff > 0.15) pose.face = "burp";
      prop(
        "feather",
        0.29 * (1 - f) * Math.cos(t * 4) + Math.max(0, t - 2.55) * 0.5,
        1.15 - 0.5 * f + Math.max(0, t - 2.55) * 0.4,
        0.14,
        Math.min(1, t * 4, Math.max(0, 3.5 - t) * 2),
        0.8 * Math.sin(t * 4),
      );
      break;
    }
    case "kiss": {
      const f = (t - 0.72) / 1.7;
      if (t > 0.3 && t < 1.12) pose.face = "burp";
      pose.tilt = -0.11 * arc;
      if (f > 0 && f < 1)
        prop("♥", 0.37 * Math.sin(f * 2), 0.55 + 0.52 * f, 0.05 + 0.16 * f, Math.min(1, (1 - f) * 4), -0.2);
      break;
    }
    case "comet": {
      const f = t / 2.7;
      pose.tilt = 0.22 * arc * Math.cos(f * Math.PI);
      pose.nod = -0.13 * arc;
      for (let i = 0; i < 7; i++) {
        const a = f - i * 0.026;
        if (a > 0 && a < 1)
          prop("✦", a - 0.5, 0.89 + 0.22 * Math.sin(a * Math.PI), 0.106 - i * 0.013, 1 - i * 0.12, a * 4);
      }
      break;
    }
    case "listen":
      pose.ear = arc * (0.8 + 0.7 * Math.sin(t * 15));
      pose.tilt = 0.23 * arc;
      pose.arm = 0.23 * arc;
      break;
    case "hum":
      pose.tilt = 0.13 * s * arc;
      pose.arm = arc * (0.25 + 0.19 * s);
      if (arc > 0.4) pose.face = "sleep";
      for (let i = 0; i < 4; i++) {
        const f = (t - 0.36 * i) / 1.65;
        if (f > 0 && f < 1)
          prop(
            i % 2 ? "♫" : "♪",
            (0.16 + f * 0.25) * (i % 2 ? 1 : -1),
            0.56 + f * 0.47,
            0.12,
            Math.sin(f * Math.PI),
            s * 0.2,
          );
      }
  }
  return pose;
}
export function drawProps(c: CanvasRenderingContext2D, items: Prop[]) {
  c.clearRect(0, 0, 640, 640);
  for (const { symbol, x, y, size, opacity, rotation } of items) {
    c.save();
    c.translate(320 + x * 480, 568 - y * 480);
    c.rotate(rotation);
    c.globalAlpha = opacity;
    c.shadowColor = "#774336";
    c.shadowBlur = 5;
    c.fillStyle = symbol === "♥" ? "#ff9fbc" : "#ffdf89";
    if (symbol === "feather") {
      c.fillStyle = "#fff7e1";
      c.beginPath();
      c.ellipse(0, 0, 11, 29, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#c6a2c4";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, -20);
      c.lineTo(0, 35);
      c.stroke();
    } else {
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "bold " + Math.max(1, size * 480) + "px Arial";
      c.fillText(symbol, 0, 0);
    }
    c.restore();
  }
}
