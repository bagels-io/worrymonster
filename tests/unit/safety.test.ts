import { expect, it } from "vitest";
import { danger } from "@/monster/safety";

it("spots worries that need a real person, however they are punctuated", () => {
  for (const text of ["I want to hurt myself", "I DON'T want to be here", "I can’t go on", "he hits me", "kms"])
    expect(danger(text), text).toBe(true);
});

it("leaves everyday worries to the monster", () => {
  for (const text of ["tomorrow", "my maths test", "nobody liked my drawing", "Mum is cross with me", ""])
    expect(danger(text), text).toBe(false);
});
