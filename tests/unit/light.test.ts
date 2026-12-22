import { describe, expect, it } from "vitest";
import { expand, harmonics, irradiance, keyLight, panorama, room, toPicture, trace, view } from "@/monster/light";
import { grades, halton } from "@/monster/pipeline";

describe("the model of the room", () => {
  it("lands every ray inside the room, whichever way it looks", () => {
    for (let a = 0; a < 6.28; a += 0.1)
      for (let up = -1.5; up < 1.5; up += 0.1) {
        const [x, y, z] = trace(
          [0, 0.42, room.seat],
          [Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up)],
        );
        expect([x, y, z].every(Number.isFinite)).toBe(true);
        expect(y).toBeGreaterThan(-1e-6);
        expect(y).toBeLessThan(room.ceiling + 1e-6);
        for (const [nx, nz] of [room.left, room.right])
          expect((x - room.corner[0]) * nx + (z - room.corner[1]) * nz).toBeGreaterThan(-1e-6);
      }
  });
  it("puts the vanishing point where the picture has it", () => {
    expect(toPicture(0, 1, 3)).toEqual([view.x, view.y]);
    expect(toPicture(0, 0, 3)[1]).toBeGreaterThan(view.y);
  });
});

describe("light from the picture", () => {
  it("makes lamps brighter than white, and leaves the night and wood alone", () => {
    expect(expand([1, 0.85, 0.4])[0]).toBeGreaterThan(5);
    expect(expand([0.03, 0.06, 0.2])).toEqual([0.03, 0.06, 0.2]);
    expect(expand([0.2, 0.1, 0.05])).toEqual([0.2, 0.1, 0.05]);
  });
  const levels = panorama(() => [0.1, 0.1, 0.3], 64);
  it("has no holes, and halves at each step", () => {
    levels.forEach((l, i) => {
      expect(l.width).toBe(Math.max(1, 64 / 2 ** i));
      expect(l.data.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    });
  });
  it("is warmer from the lamp's side", () => {
    const { lamps } = harmonics(levels[0]);
    const near = irradiance(lamps, keyLight)[0],
      far = irradiance(lamps, [-keyLight[0], -keyLight[1], -keyLight[2]])[0];
    expect(near).toBeGreaterThan(far * 1.5);
  });
});

describe("the camera", () => {
  it("looks evenly through each pixel", () => {
    const points = Array.from({ length: 8 }, (_, i) => halton(i + 1, 2));
    expect(new Set(points).size).toBe(8);
    expect(points.reduce((a, b) => a + b) / 8).toBeCloseTo(0.5, 0);
  });
  it("only ever asks less of a slower device", () => {
    for (let i = 1; i < grades.length; i++) {
      expect(grades[i].pixels).toBeLessThanOrEqual(grades[i - 1].pixels);
      expect(grades[i].fur).toBeLessThanOrEqual(grades[i - 1].fur);
      expect(grades[i].bloom).toBeLessThanOrEqual(grades[i - 1].bloom);
    }
  });
});
