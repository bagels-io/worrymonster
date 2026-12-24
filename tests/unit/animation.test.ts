import assert from "node:assert/strict";
import { test } from "vitest";
import { limb, type Pose, reachFor } from "@/monster/arm";
import { acts, chooseIdle, footfall, gesture, gestures, lasts, sleepYawnClock } from "@/monster/idle";
import {
  bursts,
  chewPhase,
  flight,
  fumble,
  fumbleTime,
  meals,
  shuffleBag,
  throwTime,
  tickles,
  toJar,
  toss,
} from "@/monster/surprises";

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
test("a thrown worry hangs in the air, then drops", () => {
  const { start, end } = throwTime,
    at = (k: number) => toss(start + k * (end - start));
  assert.ok(Math.abs(toss(0)) < 1e-9 && Math.abs(toss(9) - 1) < 1e-9);
  for (let k = 0; k < 1; k += 0.01) assert.ok(at(k + 0.01) >= at(k));
  const hang = at(0.6) - at(0.4),
    drop = at(1) - at(0.8);
  assert.ok(drop > hang * 8, `${drop} ${hang}`);
});
test("what is left of a worry comes down into the jar from above, on screen", () => {
  const jar = { x: 42, y: 40 };
  for (const mouth of [
    { x: 195, y: 420 },
    { x: 720, y: 500 },
  ]) {
    assert.deepEqual(toJar(0, mouth, jar), mouth);
    assert.deepEqual(toJar(1, mouth, jar), jar);
    const path = Array.from({ length: 101 }, (_, i) => toJar(i / 100, mouth, jar).y);
    assert.ok(Math.min(...path) > 5 && Math.min(...path) < jar.y - 5, String(Math.min(...path)));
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

test("any idle routine can come first", () => {
  const first = new Set(Array.from({ length: 2000 }, () => chooseIdle()()));
  assert.equal(first.size, gestures.length + 4);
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

const rest: Pose = { shoulder: 0, elbow: 0, wrist: 0, upper: 1, fore: 1 };
const size = ([x, y]: [number, number]) => Math.hypot(x, y);

test("each joint turns only what hangs from it, and bones keep their length", () => {
  for (const i of [0, 1]) {
    const d = i * 2 - 1,
      hanging = limb(i, rest);
    // Turning the shoulder carries the whole arm round, outwards and up.
    const lifted = limb(i, { ...rest, shoulder: 1 });
    assert(Math.abs(size(lifted.elbow) - size(hanging.elbow)) < 1e-9);
    assert(Math.abs(size(lifted.paw) - size(hanging.paw)) < 1e-9);
    assert(lifted.paw[1] > hanging.paw[1] + 50 && lifted.paw[0] * d > hanging.paw[0] * d);
    // Bending the elbow, however far, hardly moves it but swings the paw.
    const straight = size([hanging.paw[0] - hanging.elbow[0], hanging.paw[1] - hanging.elbow[1]]);
    for (const elbow of [-2.6, -1.5, -0.6, 0.6, 1.5]) {
      const { elbow: at, paw } = limb(i, { ...rest, elbow });
      assert(size([at[0] - hanging.elbow[0], at[1] - hanging.elbow[1]]) < 14, `the elbow moved at ${elbow}`);
      const fore = size([paw[0] - at[0], paw[1] - at[1]]);
      assert(Math.abs(fore / straight - 1) < 0.2, `forearm ${fore} of ${straight} at ${elbow}`);
      assert((paw[0] - hanging.paw[0]) * d * Math.sign(elbow) > 20, `bent the wrong way at ${elbow}`);
    }
  }
});

// Where his paws go, from the shoulder and towards his middle: a spot, how far
// around it his head or body may carry it, and how monster.ts gets there.
const touches = {
  lips: [-142, 40, 30, -0.3, { upper: 0.95, most: 1.7 }],
  tummy: [-85, -128, 20, 0.12, { upper: 0.9 }],
  eyes: [-77, 132, 25, 0.4, { bend: -3.9, upper: 0.8, most: 1.6 }],
  hat: [-60, 215, 20, 1.4, { bend: 1.2, upper: 1.3, most: 1.7 }],
} as const;

test("a paw lands where it was sent, and the arm never flicks to another pose", () => {
  for (const [name, [x, y, around, lift, how]] of Object.entries(touches))
    for (const i of [0, 1]) {
      const d = i * 2 - 1;
      for (let dx = -around; dx <= around; dx += 5)
        for (let dy = -around; dy <= around; dy += 5) {
          const pose = reachFor(i, d * (x + dx), y + dy, lift, how);
          const { paw } = limb(i, pose);
          const missed = size([paw[0] - d * (x + dx), paw[1] - y - dy]);
          assert(missed < 5, `${name}: missed by ${missed}`);
          // Folded in front of him, but up on the outside to his hat.
          assert(pose.elbow > 0 === (name === "hat"), `${name}: elbow at ${pose.elbow}`);
          const next = reachFor(i, d * (x + dx) + 1, y + dy, lift, how);
          for (const key of ["shoulder", "elbow", "fore"] as const)
            assert(Math.abs(next[key] - pose[key]) < 0.15, `${name}: ${key} jumped`);
        }
    }
});

test("the arms push down nearly straight as he gets up", () => {
  for (const i of [0, 1])
    for (let rise = 0; rise <= 100; rise += 5) {
      const { elbow } = reachFor(i, (i * 2 - 1) * -59, -281 - rise, -0.15, { bend: 0, upper: 1.25 });
      assert(Math.abs(elbow) < 1.2, `elbow ${elbow} after rising ${rise}`);
    }
});

test("he turns on his own two feet: one stays put on the rug while the other steps", () => {
  const at = (facing: number) => [0, 1].map((i) => footfall(facing, i));
  // Facing us, before and after, both feet are down and straight.
  for (const turns of [0, 2 * Math.PI, 4 * Math.PI])
    for (const foot of at(turns)) {
      assert.ok(Math.abs(foot.turn) < 1e-6);
      assert.ok(foot.lift < 1e-6);
    }
  const step = 0.01;
  for (let facing = step; facing < 4 * Math.PI; facing += step) {
    const now = at(facing),
      next = at(facing + step);
    assert.ok(Math.min(now[0].lift, now[1].lift) < 0.05, `a foot is down at ${facing}`);
    now.forEach((foot, i) => {
      assert.ok(Math.abs(foot.turn) < 0.75, `his foot keeps up at ${facing}`);
      // A foot on the rug doesn't slide: it falls behind exactly as fast as he turns.
      if (!foot.lift && !next[i].lift) assert.ok(Math.abs(foot.turn - next[i].turn - step) < 1e-6);
    });
  }
});

test("every time he sits down he bends his knees first and then lands with a bounce", () => {
  for (const [name, from, rate] of [
    ["stand", 2.88, 1],
    ["dance", 4.8, 1.1],
    ["disco", 3, 1.1],
    ["twirl", 7, 1],
  ] as const) {
    const p = (t: number) => gesture(name, from + t / rate);
    let last = 1;
    for (let t = 0.05; t < 1.1; t += 0.01) {
      assert.ok(p(t).stand <= last + 1e-9, `${name} only goes down`);
      last = p(t).stand;
    }
    assert.ok(p(0.5).stand > 0.45 && p(0.5).stand < 0.65, `${name} squats`);
    assert.ok(p(0.8).stand < 1e-6, `${name} is down`);
    assert.ok(p(0.9).lift < -15, `${name} lands with his weight`);
  }
});
