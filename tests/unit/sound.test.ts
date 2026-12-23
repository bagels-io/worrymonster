import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { test } from "vitest";
import { cueClock, cues, foley } from "@/monster/cues";
import { lasts, type Gesture } from "@/monster/idle";
import hellos from "@/monster/hellos.json";
import { tunes } from "@/monster/music";
import replies from "@/monster/replies.json";

test("every effect has a recording, and every recording is used", () => {
  const files = readdirSync("public/audio/fx").map((file) => file.replace(".mp3", ""));
  assert.deepEqual(files.sort(), [...foley].sort());
  for (const tune of Object.keys(tunes)) assert.ok(existsSync(`public/audio/music-${tune}.mp3`));
});

test("everything he says has a recording, and every recording is used", () => {
  const files = readdirSync("public/audio").filter((file) => /^(hello|reply)-/.test(file));
  const named = (kind: string, lines: string[]) => lines.map((_, i) => `${kind}-${String(i + 1).padStart(2, "0")}.mp3`);
  assert.deepEqual(files.sort(), [...named("hello", hellos), ...named("reply", replies)]);
});

test("each cue plays once, in its move, at any frame rate", () => {
  for (const [name, all] of Object.entries(cues) as [Gesture, (typeof cues)["yawn"]][])
    for (const fps of [15, 60, 120]) {
      const clock = cueClock(),
        heard = [];
      for (let t = 0.001; t < lasts(name); t += 1 / fps) heard.push(...clock(name, t).due);
      assert.deepEqual(heard, all, name);
    }
});

test("sounds missed in a hidden tab stay missed, and breaking off is noticed", () => {
  const clock = cueClock();
  assert.equal(clock("twirl", 0.1).due.length, 0);
  assert.equal(clock("twirl", 7).due.length, 0);
  assert.equal(clock("twirl", 8.1).due.length, 0);
  assert.equal(clock(null, 0).cut, false);
  clock("hum", 0.5);
  assert.equal(clock(null, 0).cut, true);
  assert.equal(clock(null, 0).cut, false);
});
