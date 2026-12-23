import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { test } from "vitest";
import { acts, gesture, gestures, type Gesture } from "@/monster/idle";
import { babble, blinker, hold, mouthTrack, speech, spring, wordTimes } from "@/monster/motion";
import map from "@/monster/rig.json";

test("springs land on target and never blow up at any frame rate", () => {
  for (const dt of [1 / 240, 1 / 60, 1 / 12, 0.1, 2])
    for (const damping of [0.2, 0.6, 1]) {
      const s = spring(4, damping);
      s.kick(50);
      for (let t = 0; t < 12; t += dt) {
        s.to(1, dt);
        assert(Math.abs(s.x) < 20);
      }
      assert(Math.abs(s.x - 1) < 1e-3);
    }
});
test("springs follow the same path however often they are drawn", () => {
  const smooth = spring(3, 0.4),
    slow = spring(3, 0.4);
  for (let i = 0; i < 40; i++) smooth.to(1, 1 / 120);
  for (let i = 0; i < 4; i++) slow.to(1, 1 / 12);
  assert(Math.abs(smooth.x - slow.x) < 1e-9);
});
test("he blinks now and then, and always opens his eyes again", () => {
  const blink = blinker();
  let shut = 0,
    blinks = 0,
    was = 0;
  for (let t = 0; t < 60; t += 1 / 60) {
    const k = blink(t);
    assert(k >= 0 && k <= 1);
    if (k > 0.5) shut++;
    if (k > 0.5 && was <= 0.5) blinks++;
    was = k;
  }
  assert(blinks >= 8 && blinks <= 40, String(blinks));
  assert(shut / 3600 < 0.1);
});
test("his mouth opens on loud speech, closes on silence and after the end", () => {
  const rate = 16000,
    samples = Float32Array.from({ length: rate * 2 }, (_, i) =>
      i < rate ? 0.5 * Math.sin((i / rate) * 2 * Math.PI * 220) : 0,
    );
  const track = mouthTrack(samples, rate);
  assert(speech(track, 0.5).jaw > 0.7);
  assert(speech(track, 1.5).jaw < 0.05);
  for (const t of [-1, 2.1, 99]) assert.equal(speech(track, t).jaw, 0);
  assert.equal(mouthTrack(new Float32Array(1600), rate).jaw[3], 0);
  const made = babble(2);
  assert(Math.max(...made.jaw) > 0.4 && made.jaw.every((v) => v >= 0 && v <= 1));
  assert.equal(speech(null, 1).jaw, 0);
});
test("idle routines and his parts in the shows start from rest and stay smooth", () => {
  // The achoo, and the jolt when he catches himself nodding off.
  const sudden: Partial<Record<Gesture, number>> = { sneeze: 1.21, doze: 2.21 };
  for (const name of [...gestures, ...acts, "tip", "stretch", "curious", "wave"] as const) {
    // Where he looks only counts while he is watching something.
    const frame = (t: number) => {
      const g = gesture(name, t);
      return { ...g, lookX: g.lookX * g.watch, lookY: g.lookY * g.watch };
    };
    let last = frame(0);
    for (let t = 0; t <= 4.02; t += 1 / 60) {
      const now = frame(t);
      for (const [k, value] of Object.entries(now)) {
        const before = last[k as keyof typeof last];
        if (typeof value !== "number" || typeof before !== "number") continue;
        assert(Number.isFinite(value), `${name} ${k}`);
        // Distances are in art pixels, the rest in radians or 0 to 1.
        const limit = k === "lift" || k === "lean" ? 14 : 0.6;
        if (Math.abs(t - (sudden[name] ?? -9)) < 0.05) continue;
        assert(Math.abs(value - before) < limit, `${name} ${k} jumps at ${t}`);
      }
      last = now;
    }
  }
});
test("the artwork map matches the files it describes", () => {
  const strands = Object.values(map.fur).reduce((n, [, count]) => n + count, 0);
  assert.equal(statSync("public/rig/fur.bin").size, strands * 10);
  for (const [name, { at }] of Object.entries(map.layers)) {
    assert(at[0] >= 0 && at[1] >= 0, name);
    assert(at[0] + at[2] <= map.size[0] && at[1] + at[3] <= map.size[1], name);
  }
  assert.equal(hold(1, 0, 2), 1);
});

test("words come in order as he says them, and wait for his pauses", () => {
  // Two seconds: he talks, is quiet from 0.8 to 1.4, and talks again.
  const jaw = Float32Array.from({ length: 120 }, (_, i) => (i < 48 || i >= 84 ? 0.5 : 0));
  const times = wordTimes(["One", "two.", "Three!"], { jaw, hiss: jaw, duration: 2 });
  assert.equal(times[0], 0);
  assert(times[1] > 0.2 && times[1] < 0.8, String(times));
  assert(times[2] >= 0.7 && times[2] < 1.6, String(times));
  for (const words of [["…"], ["Hi", "-", "you"]])
    for (const track of [babble(2.4), { jaw: new Float32Array(60), hiss: jaw, duration: 1 }]) {
      const all = wordTimes(words, track);
      assert(all.every((at, i) => at >= (all[i - 1] ?? 0) && at <= track.duration));
    }
});
