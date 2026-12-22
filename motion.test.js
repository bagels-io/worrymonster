import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { spring, blinker, hold, mouthTrack, speech, babble } from "./motion.js";
import { gesture, gestures } from "./idle.js";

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
test("idle routines start from rest and stay smooth", () => {
  const rest = gesture(-1, 1);
  // The achoo, and the jolt when he catches himself nodding off.
  const sudden = { sneeze: 1.21, doze: 2.21 };
  for (const name of [...gestures, "tip", "stretch", "curious", "wave"]) {
    // Where he looks only counts while he is watching something.
    const frame = (t) => {
      const g = gesture(name, t);
      return { ...g, lookX: g.lookX * g.watch, lookY: g.lookY * g.watch };
    };
    let last = frame(0);
    for (let t = 0; t <= 4.02; t += 1 / 60) {
      const now = frame(t);
      for (const k in rest) {
        if (typeof rest[k] !== "number") continue;
        assert(Number.isFinite(now[k]), `${name} ${k}`);
        // Distances are in art pixels, the rest in radians or 0 to 1.
        const limit = k === "lift" || k === "lean" ? 14 : 0.6;
        if (Math.abs(t - sudden[name]) < 0.05) continue;
        assert(Math.abs(now[k] - last[k]) < limit, `${name} ${k} jumps at ${t}`);
      }
      last = now;
    }
  }
});
test("the artwork map matches the files it describes", () => {
  const map = JSON.parse(readFileSync("rig.json"));
  const strands = Object.values(map.fur).reduce((n, [, count]) => n + count, 0);
  assert.equal(statSync("public/rig/fur.bin").size, strands * 10);
  for (const [name, { at }] of Object.entries(map.layers)) {
    assert(at[0] >= 0 && at[1] >= 0, name);
    assert(at[0] + at[2] <= map.size[0] && at[1] + at[3] <= map.size[1], name);
  }
  assert.equal(hold(1, 0, 2), 1);
});
