import { test } from "node:test";
import assert from "node:assert/strict";
import {
  shuffleBag,
  meals,
  bursts,
  tickles,
  flight,
  chewPhase,
} from "./surprises.js";
test("no adjacent repeats and all variants per round", () => {
  for (const choices of [meals, bursts, tickles]) {
    const next = shuffleBag(choices);
    let last;
    for (let round = 0; round < 1000; round++) {
      const seen = new Set();
      for (const _ of choices) {
        const n = next();
        assert.notEqual(last, n);
        seen.add(n);
        last = n;
      }
      assert.equal(seen.size, choices.length);
    }
  }
});
test("every flight lands at the mouth and five chews finish by the pause", () => {
  for (const meal of meals) {
    for (const side of [-1, 1])
      for (const t of [0, 1])
        assert.ok(Math.hypot(...flight(meal, t, side)) < 1e-8);
    assert.equal(chewPhase(meal, 1.4), 0);
    assert.equal(chewPhase(meal, 3.2), 5);
  }
});
import { gestures, gesture, chooseIdle, sleepYawnClock } from "./idle.js";
test("all idle routines play and settle back to neutral", () => {
  const pick = chooseIdle();
  const seen = new Set(Array.from({ length: gestures.length + 4 }, pick));
  assert.equal(seen.size, gestures.length + 4);
  for (const name of gestures) {
    assert(seen.has(name));
    const rest = gesture(name, 5);
    assert(
      Array.from({ length: 40 }, (_, i) => gesture(name, i / 10)).some(
        (frame) => JSON.stringify(frame) !== JSON.stringify(rest),
      ),
    );
    assert.deepEqual(gesture(name, 4.01), rest);
  }
});

test("paws brace before rising and again before sitting", () => {
  const start = gesture("stand", 0.46);
  assert(start.brace > 0.95 && start.stand < 0.05 && start.lift < 0);
  const upright = gesture("stand", 2);
  assert.equal(upright.stand, 1);
  assert.equal(upright.brace, 0);
  assert(gesture("stand", 3.52).brace > 0.95);
  assert.equal(gesture("stand", 4).stand, 0);
  assert.equal(gesture("yawn", 1.5).face, "yawn");
});

test("sleep yawns stretch, settle, recur and cancel on wake or reduced motion", () => {
  const age = sleepYawnClock(() => 0.5);
  assert.equal(age(true, 0), null);
  assert.equal(age(true, 8), null);
  assert.equal(age(true, 9), 0);
  const peak = gesture("yawn", age(true, 10.8));
  assert.equal(peak.face, "yawn");
  assert(peak.arm > 1.8 && peak.nod < 0 && peak.lift > 17);
  assert.equal(gesture("yawn", age(true, 12.3)).face, "sleep");
  assert.equal(age(true, 13), null);
  assert.equal(age(true, 41), 0);
  assert.equal(age(false, 42), null);
  assert.equal(age(true, 43), null);
});
