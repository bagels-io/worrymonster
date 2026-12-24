import assert from "node:assert/strict";
import { test } from "vitest";
import { cooled, eddy } from "@/monster/fx";
import { makeSheet } from "@/monster/sheet";

const seeded = () => {
  let s = 7;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const run = (fps: number, until: number) => {
  const sheet = makeSheet(500, 200, 70, seeded());
  for (let i = 1; i / fps <= until + 1e-9; i++) sheet.to(i / fps);
  return sheet;
};

test("the note starts flat and exactly as big as it was on the page", () => {
  const { drawn, cols, rows } = makeSheet(500, 200, 70, seeded());
  const last = (cols * rows - 1) * 3;
  assert.ok(Math.abs(Math.abs(drawn[last] - drawn[0]) - 500) < 1);
  assert.ok(Math.abs(Math.abs(drawn[last + 1] - drawn[1]) - 200) < 1);
});

test("paper bends but doesn't stretch while it is lifted", () => {
  const { drawn, cols, rows } = run(60, 0.3);
  const rest = 500 / (cols - 1);
  for (let r = 0; r < rows; r++)
    for (let c = 1; c < cols; c++) {
      const i = (r * cols + c) * 3;
      const long = Math.hypot(drawn[i] - drawn[i - 3], drawn[i + 1] - drawn[i - 2], drawn[i + 2] - drawn[i - 1]);
      assert.ok(long < rest * 1.08, `link ${r},${c} is ${long / rest} times its length`);
    }
});

test("it ends as a ball, whatever the frame rate", () => {
  for (const fps of [30, 60, 120]) {
    const { drawn } = run(fps, 1);
    let far = 0;
    for (let i = 0; i < drawn.length; i += 3) far = Math.max(far, Math.hypot(drawn[i], drawn[i + 1], drawn[i + 2]));
    assert.ok(far > 20 && far < 50, `${fps} fps: ${far}`);
  }
  const a = run(30, 0.5).drawn,
    b = run(120, 0.5).drawn;
  assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 0.5));
});

test("smoke cools the same at any frame rate, and fastest while hottest", () => {
  let steps = 1;
  for (let i = 0; i < 60; i++) steps = cooled(steps, 1 / 60);
  assert.ok(Math.abs(steps - cooled(1, 1)) < 1e-9);
  assert.ok(1 - cooled(1, 0.05) > (0.4 - cooled(0.4, 0.05)) / 0.4);
  const air = eddy(300, -200, 5, 10);
  assert.ok(Math.hypot(air.x, air.y) <= 12);
});
