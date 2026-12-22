import assert from "node:assert/strict";
import { test } from "vitest";
import { elbowAt, foldTo, FOREARM, REST, reachFor, wrist } from "@/monster/arm";
import { acts, chooseIdle, gesture, gestures, lasts, sleepYawnClock } from "@/monster/idle";
import { bursts, chewPhase, flight, fumble, fumbleTime, meals, shuffleBag, tickles } from "@/monster/surprises";

test("no adjacent repeats and all variants per round", () => {
  for (const choices of [meals, bursts, tickles]) {
    const next = shuffleBag<string>(choices);
    let last: string | undefined;
    for (let round = 0; round < 1000; round++) {
      const seen = new Set();
      for (let i = 0; i < choices.length; i++) {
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
    for (const side of [-1, 1]) for (const t of [0, 1]) assert.ok(Math.hypot(...flight(meal, t, side)) < 1e-8);
    assert.equal(chewPhase(meal, 1.4), 0);
    assert.equal(chewPhase(meal, 3.2), 5);
  }
});
test("a knocked hat or bag stays askew until the paw arrives, then settles", () => {
  const rest = { knock: 0, reach: 0, shock: 0 };
  assert.deepEqual(fumble(-1), rest);
  assert.deepEqual(fumble(fumbleTime), rest);
  const before = fumble(0.55),
    held = fumble(1.3),
    fixed = fumble(2.04);
  assert(before.knock > 0.8 && before.reach === 0);
  assert(held.knock > 0.9 && held.reach === 1);
  assert(Math.abs(fixed.knock) < 0.01 && fixed.reach === 1);
  assert(fumble(fumbleTime - 0.01).reach < 0.01);
});

test("all idle routines play and settle back to neutral", () => {
  const pick = chooseIdle();
  const seen = new Set(Array.from({ length: gestures.length + 4 }, pick));
  assert.equal(seen.size, gestures.length + 4);
  for (const name of gestures) {
    assert(seen.has(name));
    const rest = gesture(name, 60);
    assert(
      Array.from({ length: 40 }, (_, i) => gesture(name, i / 10)).some(
        (frame) => JSON.stringify(frame) !== JSON.stringify(rest),
      ),
    );
    assert.deepEqual(gesture(name, lasts(name) + 0.01), rest);
  }
});

test("his parts in the shows are kept for the shows, and settle too", () => {
  const pick = chooseIdle();
  const seen = new Set<string>(Array.from({ length: gestures.length + 4 }, pick));
  for (const name of acts) {
    assert(!seen.has(name));
    assert.notDeepEqual(gesture(name, 1), gesture(null, 1));
    assert.deepEqual(gesture(name, 4.01), gesture(null, 0));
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
  assert(gesture("yawn", 1.7).yawn > 0.95);
});

test("a twirl shows every side, on his feet, and ends facing us", () => {
  const frames = Array.from({ length: 801 }, (_, i) => gesture("twirl", i / 100));
  assert.equal(frames[0].spin, 0);
  frames.forEach((now, i) => {
    const before = frames[i - 1] ?? now;
    assert(now.spin >= before.spin && now.spin - before.spin < 0.02, `jumped at ${i / 100}`);
    if (now.spin % 1 > 0.001) assert.equal(now.stand, 1);
  });
  for (const side of [0.25, 0.5, 0.75]) assert(frames.some((now) => Math.abs(now.spin - side) < 0.01));
  // Whole turns, done before the big stretch and before he sits.
  assert(Math.abs(gesture("twirl", 6.2).spin - 2) < 1e-9);
  assert(gesture("twirl", 6.2).armL > 1.5);
  assert.equal(gesture("twirl", 8).stand, 0);
});

test("sleep yawns stretch, settle, recur and cancel on wake or reduced motion", () => {
  const age = sleepYawnClock(() => 0.5);
  assert.equal(age(true, 0), null);
  assert.equal(age(true, 8), null);
  assert.equal(age(true, 9), 0);
  const peak = gesture("yawn", age(true, 10.8)!);
  assert(peak.yawn > 0.95 && peak.jaw > 0.85);
  assert(peak.armL > 1.8 && peak.nod < 0 && peak.lift > 16);
  assert(gesture("yawn", age(true, 12.3)!).yawn < 0.05);
  assert.equal(age(true, 13), null);
  assert.equal(age(true, 41), 0);
  assert.equal(age(false, 42), null);
  assert.equal(age(true, 43), null);
});

test("arms bend at the elbow, keep their length and can reach for things", () => {
  for (const i of [0, 1]) {
    const straight = wrist(i, 0, 0),
      bent = wrist(i, 0, 0.55);
    const gap = Math.hypot(bent[0] - straight[0], bent[1] - straight[1]);
    assert(gap > 25, `only moved ${gap}`);
    assert(Math.abs(Math.hypot(...straight) - REST[i][2]) < 1);
    assert(Math.hypot(...bent) <= Math.hypot(...straight));
    // Across the tummy, by his mouth and up at his hat.
    const d = i * 2 - 1;
    for (const [x, y, curl] of [
      [-90, -120, -0.6],
      [-150, 60, -1.2],
      [-40, 230, 0.4],
    ]) {
      const [turn, far] = reachFor(i, d * curl, d * x, y);
      const [px, py] = wrist(i, d * turn, d * curl, far, 30);
      assert(turn > -2.4 && turn <= 3.9, `turned ${turn}`);
      if (far > 0.79 && far < 1.74) assert(Math.hypot(px - d * x, py - y) < 12, `missed by ${px - d * x}, ${py - y}`);
    }
  }
});

test("a folded arm puts the paw where it was sent, on either side", () => {
  for (const i of [0, 1]) {
    const d = i * 2 - 1,
      [ax, ay] = REST[i],
      size = Math.hypot(ax, ay);
    // To the lips, the tummy and an eye, all in reach of a forearm held close.
    for (const [across, up] of [
      [-95, 60],
      [-110, -20],
      [-40, 110],
    ]) {
      const x = across * d,
        [turn, long] = foldTo(i, x, up),
        c = Math.cos(turn * d),
        s = Math.sin(turn * d),
        far = (FOREARM * long) / size;
      assert(Math.hypot((ax * c - ay * s) * far - x, (ax * s + ay * c) * far - up) < 0.01);
      assert(turn < 0.8, "never folds outwards");
    }
    // Turning at the shoulder carries the elbow round without changing the bone.
    assert(Math.abs(Math.hypot(...elbowAt(i, 0.7)) - Math.hypot(...elbowAt(i))) < 1e-9);
  }
});
