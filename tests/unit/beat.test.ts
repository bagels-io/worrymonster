import assert from "node:assert/strict";
import { test } from "vitest";
import { beatWait, gesture } from "@/monster/idle";
import { theme, tunes } from "@/monster/music";
import { follower } from "@/monster/pulse";
import { gulpTime, hush, hushed, ripple, rippleTime } from "@/monster/surprises";

test("the loop of his theme is a whole number of bars, so the beat never slips", () => {
  const { from, to } = tunes.awake;
  for (const time of [from, to - from]) {
    const bars = time / theme.beat / 4;
    assert.ok(Math.abs(bars - Math.round(bars)) < 1e-9);
  }
});

test("whenever he starts to dance, he comes down on the beat", () => {
  for (let beat = 0; beat < 9; beat += 0.13) {
    const wait = beatWait(beat);
    assert.ok(wait >= 0 && wait < theme.beat);
    // The lowest point of each bounce, once he is up on his feet.
    let low = 0,
      at = 0;
    for (let t = 2; t < 2.6; t += 0.005) {
      const { lift } = gesture("dance", t);
      if (lift < low) [low, at] = [lift, t];
    }
    const heard = beat + (wait + at) / theme.beat;
    // Up to a fifth of a beat early, for his body to catch up.
    const off = Math.round(heard) - heard;
    assert.ok(off > 0 && off < 0.2, `${off} off the beat`);
  }
  assert.equal(beatWait(null), 0);
});

test("the pulse follows the low notes, at any volume, and rests in silence", () => {
  for (const loud of [0.05, 0.3]) {
    const follow = follower();
    let high = 0,
      low = 1;
    for (let t = 0; t < 12; t += 1 / 60) {
      const pulse = follow(t % 0.6 < 0.15 ? loud : loud * 0.2, 1 / 60);
      assert.ok(pulse >= 0 && pulse <= 1);
      if (t > 6) [high, low] = [Math.max(high, pulse), Math.min(low, pulse)];
    }
    assert.ok(high > 0.8 && low < 0.3, `${low} to ${high}`);
    for (let t = 0; t < 3; t += 1 / 60) follow(0, 1 / 60);
    assert.ok(follow(0, 1 / 60) < 0.001);
  }
});

test("the hush comes just before the gulp and the ring of light is gone when it says", () => {
  assert.equal(hushed(hush.start), 0);
  assert.ok(hushed(hush.end) > 0.95 && hush.end < gulpTime);
  assert.equal(hushed(gulpTime + 0.4), 0);
  assert.equal(ripple(-1).bright, 0);
  assert.equal(ripple(rippleTime).bright, 0);
  let last = -1;
  for (let age = 0; age < rippleTime; age += 0.05) {
    assert.ok(ripple(age).reach > last);
    last = ripple(age).reach;
  }
});
