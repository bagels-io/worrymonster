import assert from "node:assert/strict";
import { test } from "vitest";
import { danger } from "@/monster/danger";
import { gesture } from "@/monster/idle";
import { aboutFire, magicWord, season, secretKeys, showReply, shows } from "@/monster/magic";
import replies from "@/monster/replies.json";
import { loopTime } from "@/monster/shows";
import { breath, burpTime } from "@/monster/surprises";

const word = (text: string) => magicWord(text, () => "disco");

test("a magic word works however it is typed, but only as the whole note", () => {
  assert.equal(word("dragon"), "dragon");
  assert.equal(word("  DRAGON!!! "), "dragon");
  assert.equal(word("Let’s dance 🕺"), "disco");
  assert.equal(word("Good night, "), "night");
  assert.equal(word("abracadabra"), "disco");
  for (const worry of [
    "I'm scared of dragons",
    "I can't dance at the school disco",
    "nobody says thank you",
    "it might snow tomorrow",
    "",
    "!!!",
  ])
    assert.equal(word(worry), null, worry);
});

test("nothing that could be a real worry by itself sets off a show", () => {
  for (const worry of ["fire", "ghosts", "monsters", "party", "fireworks", "storm", "dark", "school", "death", "night"])
    assert.equal(word(worry), null, worry);
});

test("every show has a line to go with it", () => {
  for (const show of shows) assert.ok(replies[showReply[show]], show);
  assert.match(replies[showReply.dragon], /Spicy/);
  // The safety check comes first, so it mustn't catch any of them.
  for (const text of ["dragon", "boo", "space", "love", "good night"]) assert.ok(!danger(text), text);
});

test("a worry about fire is never set alight", () => {
  for (const worry of ["what if there's a fire", "my toast was burnt", "The smoke alarm!", "candles", "a volcano"])
    assert.ok(aboutFire(worry), worry);
  for (const worry of ["tomorrow", "my maths test", "I miss my friend"]) assert.ok(!aboutFire(worry), worry);
});

test("the secret keys work in order, after a false start and more than once", () => {
  const code = "ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a".split(" ");
  const press = secretKeys();
  const enter = (keys: string[]) => keys.map(press).at(-1);
  assert.ok(enter(code));
  assert.ok(enter(["ArrowUp", ...code]));
  assert.ok(!enter(code.toSpliced(4, 1)));
  assert.ok(enter(code.with(8, "B")));
});

test("the windows know what time of year it is", () => {
  const on = (month: number, day: number) => season(new Date(2026, month - 1, day, 12));
  assert.equal(on(12, 24), "christmas");
  assert.equal(on(12, 27), "snow");
  assert.equal(on(12, 31), "newyear");
  assert.equal(on(1, 1), "newyear");
  assert.equal(on(1, 6), "snow");
  assert.equal(on(1, 7), null);
  assert.equal(on(2, 14), "love");
  assert.equal(on(10, 31), "spooky");
  assert.equal(on(11, 5), "bonfire");
  assert.equal(on(7, 1), null);
});

test("he breathes in, then fire comes out, and it is all over before he speaks", () => {
  assert.deepEqual(breath(0), { inhale: 0, flame: 0, after: 0 });
  assert.ok(breath(0.33).inhale > 0.95 && breath(0.33).flame === 0);
  assert.equal(breath(1).flame, 1);
  assert.equal(breath(1.7).flame, 0);
  assert.ok(burpTime("fire") > 1.7);
});

test("a longer part in a show starts and ends at rest, without a jump in the middle", () => {
  for (const length of [4, 6, 9.5]) {
    assert.equal(loopTime(0, length), 0);
    assert.equal(loopTime(length, length), 4);
    let last = 0;
    for (let at = 0; at <= length; at += 1 / 60) {
      const t = loopTime(at, length);
      assert.ok(t >= 0 && t <= 4);
      const before = gesture("dance", last),
        now = gesture("dance", t);
      for (const key of ["armL", "armR", "tilt", "turn"] as const)
        assert.ok(Math.abs(now[key] - before[key]) < 0.6, `${key} jumps at ${at} of ${length}`);
      last = t;
    }
  }
});
