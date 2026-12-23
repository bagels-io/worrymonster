import assert from "node:assert/strict";
import { test } from "vitest";
import { type BagPush, FLAP_OVER, type HatPush, looseBag, looseHat, shaken } from "@/monster/loose";
import { solidGeometry, solids } from "@/monster/solid";

const calm: HatPush = {
  pull: 0,
  nod: 0,
  roll: 0,
  held: 0,
  sits: { x: 0, y: 0, z: 0 },
  pinch: 0,
  wind: 1,
  time: 0,
};
const hanging: BagPush = { pullX: 0, pullY: 0, swing: 0, twist: 0, shut: 0 };
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

test("a tossed hat flies, lands, bounces lower and comes to rest", () => {
  const hat = looseHat();
  hat.toss(640, { x: -1.5, y: 3, z: -1.2 });
  const tops: number[] = [];
  let before = 0,
    rising = true,
    bent = 0;
  for (let t = 0; t < 8; t += 1 / 60) {
    hat.move(calm, 1 / 60);
    assert.ok(hat.up >= 0);
    if (rising && hat.up < before) tops.push(before);
    rising = hat.up > before;
    before = hat.up;
    bent = Math.max(bent, ...hat.brim.map(Math.abs));
    assert.ok(Math.abs(hat.tilt.x) < 1.2 && Math.abs(hat.tilt.z) < 1.2);
    assert.ok(hat.brim.every((x) => Math.abs(x) < 45));
  }
  near(tops[0], 640 ** 2 / 3000, 8);
  assert.ok(tops[1] > 3 && tops[1] < tops[0] / 3);
  assert.ok(bent > 5);
  for (const x of [hat.up, ...Object.values(hat.tilt), ...hat.brim, ...hat.crown]) near(x, 0, 0.1);
});

test("a hat that is spun right round comes back facing the front", () => {
  const hat = looseHat();
  hat.toss(520, {}, 1);
  for (let t = 0; t < 8; t += 1 / 60) hat.move(calm, 1 / 60);
  near(Math.cos(hat.tilt.y), 1, 0.001);
  assert.ok(hat.tilt.y > 6);
});

test("a paw can lift the hat, and it follows back down", () => {
  const hat = looseHat();
  for (let t = 0; t < 1; t += 1 / 60) hat.move({ ...calm, held: 12 }, 1 / 60);
  near(hat.up, 12, 1);
  for (let t = 0; t < 2; t += 1 / 60) hat.move(calm, 1 / 60);
  near(hat.up, 0, 0.1);
});

test("a knocked bag swings, opens and hangs still again once it is shut", () => {
  const bag = looseBag();
  bag.knock(4.6, 270, 7);
  bag.open(14);
  let left = 0,
    right = 0,
    open = 0;
  for (let t = 0; t < 12; t += 1 / 60) {
    bag.move({ ...hanging, shut: t > 1.4 && t < 2.4 ? 1 : 0 }, 1 / 60);
    left = Math.min(left, bag.turn.z);
    right = Math.max(right, bag.turn.z);
    open = Math.max(open, bag.flap[0]);
    assert.ok(bag.up >= 0 && bag.turn.x <= 0 && bag.note >= 0);
    assert.ok(bag.flap[0] >= 0 && bag.flap[0] <= FLAP_OVER);
  }
  assert.ok(right > 0.25 && left < -0.1, `${left} to ${right}`);
  assert.ok(open > 1.8);
  for (const x of [bag.up, bag.note, ...Object.values(bag.turn), ...bag.flap, ...bag.sag]) near(x, 0, 0.05);
});

test("a slow screen sees the same fall as a fast one", () => {
  const runs = [30, 60, 120].map((rate) => {
    const hat = looseHat(),
      bag = looseBag();
    hat.toss(500, { x: -2 });
    bag.knock(3, 150);
    for (let i = 0; i < rate * 0.5; i++) {
      hat.move(calm, 1 / rate);
      bag.move(hanging, 1 / rate);
    }
    return [hat.up, hat.tilt.x * 50, bag.turn.z * 50];
  });
  for (const run of runs) run.forEach((x, i) => near(x, runs[2][i], 1));
});

test("nothing is shaken by standing still, or by turning up", () => {
  const shake = shaken();
  for (let i = 0; i < 5; i++) assert.equal(shake(400, 1 / 60), 0);
  assert.ok(shake(410, 1 / 60) > 0);
});

test("the hat and bag only wear what was drawn of them", () => {
  // How far each reaches in the drawing. Outside it there is only his fur.
  for (const [name, x0, x1, y0, y1] of [
    ["hat", 476, 672, 215, 331],
    ["bag", 281, 405, 646, 772],
  ] as const) {
    const g = solidGeometry(solids[name]());
    const skin = g.getAttribute("skin"),
      part = g.getAttribute("woolly"),
      point = g.getAttribute("position");
    for (let i = 0; i < skin.count; i++) {
      assert.ok([point.getX(i), point.getY(i), point.getZ(i)].every(Number.isFinite));
      // The notes and the strap have colours of their own.
      if (part.getX(i) > 4) continue;
      assert.ok(skin.getX(i) > x0 && skin.getX(i) < x1 && skin.getY(i) > y0 && skin.getY(i) < y1);
    }
  }
});
