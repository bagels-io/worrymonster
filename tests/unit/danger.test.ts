import assert from "node:assert/strict";
import { test } from "vitest";
import { danger } from "@/monster/danger";

test("offers real help for serious worries", () => {
  for (const text of [
    "I want to hurt myself",
    "I don’t want to be here",
    "i dont wanna live",
    "I wanna disappear",
    "I do not want to wake up",
    "I cannot go on",
    "thinking about suicide",
    "gonna kill myself",
    "My dad hit me",
    "I'm being bullied",
    "kms",
    "he threatened me",
    "self-harm",
    "He is abusive",
  ])
    assert(danger(text), text);
});

test("everyday worries still go to the monster", () => {
  for (const text of [
    "I scraped my knee",
    "The curtains draped badly",
    "I lost my syllabus",
    "I'll spend my life at this desk",
    "I will spend it all on sweets",
    "It just hit me that I have an exam",
    "tomorrow",
  ])
    assert(!danger(text), text);
});
