import assert from "node:assert/strict";
import { Group, MeshBasicMaterial, Vector3 } from "three";
import { test } from "vitest";
import { chooseIdle, gesture, gestures, sleepYawnClock } from "@/monster/idle";
import { sculptArm } from "@/monster/sculpt";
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
  const peak = gesture("yawn", age(true, 10.8)!);
  assert.equal(peak.face, "yawn");
  assert(peak.arm > 1.8 && peak.nod < 0 && peak.lift > 17);
  assert.equal(gesture("yawn", age(true, 12.3)!).face, "sleep");
  assert.equal(age(true, 13), null);
  assert.equal(age(true, 41), 0);
  assert.equal(age(false, 42), null);
  assert.equal(age(true, 43), null);
});

test("elbows and wrists bend the paw while the shoulder stays anchored", () => {
  for (const side of [-1, 1]) {
    const arm = sculptArm(new Group(), side, new MeshBasicMaterial());
    const [, elbow, wrist] = arm.skeleton.bones;
    const positions = arm.geometry.attributes.position;
    const point = (i: number) => new Vector3().fromBufferAttribute(positions, i);
    const sample = (i: number) => arm.applyBoneTransform(i, point(i));
    const nearest = (x: number, y: number) => {
      let best = 0;
      for (let i = 0; i < positions.count / 2; i++) {
        const distance = (j: number) => Math.hypot(positions.getX(j) - side * x, positions.getY(j) - y);
        if (distance(i) < distance(best)) best = i;
      }
      return best;
    };
    const shoulder = nearest(0, 0),
      paw = nearest(68, -119);
    elbow.rotation.z = side * 0.55;
    arm.updateMatrixWorld(true);
    const bent = sample(paw);
    assert(bent.distanceTo(point(paw)) > 25);
    wrist.rotation.z = side * 0.3;
    arm.updateMatrixWorld(true);
    assert(sample(paw).distanceTo(bent) > 6);
    assert(sample(shoulder).distanceTo(point(shoulder)) < 0.001);
  }
});
