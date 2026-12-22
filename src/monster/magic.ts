// The secrets: words that set off a show when they are the whole note, a key sequence, and what
// time of year it is outside the windows. Everything is matched here in the browser.

// These are all words nobody would write as a worry. "Fire", "ghosts", "storms" or "fireworks" on
// their own are real fears, so they get no show: "dragon", "boo" and "yay" do that job instead.
const words = {
  dragon: ["dragon", "dragons", "roar", "rawr", "dracarys"],
  boo: ["boo", "peekaboo", "peek a boo"],
  disco: ["disco", "dance", "boogie", "dance party", "lets dance"],
  party: ["party time", "happy birthday", "surprise", "confetti", "balloons"],
  bubbles: ["bubble", "bubbles"],
  rainbow: ["rainbow", "rainbows", "unicorn", "unicorns"],
  yay: ["yay", "hooray", "hurray", "hurrah", "woohoo", "woo hoo", "yippee"],
  space: ["space", "moon", "rocket", "astronaut", "blast off", "to the moon"],
  snow: ["snow", "snowman", "let it snow", "merry christmas", "happy christmas", "ho ho ho", "santa"],
  love: ["thank you", "thanks", "thank you monster", "i love you", "love you", "hug", "hugs", "love"],
  night: ["good night", "goodnight", "night night", "nighty night", "sweet dreams"],
} as const;
export type Show = keyof typeof words;
export const shows = Object.keys(words) as Show[];
const anyShow = ["magic", "abracadabra", "hocus pocus", "easter egg", "open sesame"];
const lookup = new Map<string, Show>(shows.flatMap((show) => words[show].map((word) => [word, show] as const)));

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function magicWord(text: string, surprise: () => Show): Show | null {
  const word = plain(text);
  return lookup.get(word) ?? (anyShow.includes(word) ? surprise() : null);
}

// A reply that suits the show, from the lines he already has a voice for (see replies.json).
export const showReply: Record<Show, number> = {
  dragon: 5,
  boo: 12,
  disco: 18,
  party: 18,
  bubbles: 15,
  rainbow: 16,
  yay: 7,
  space: 19,
  snow: 13,
  love: 19,
  night: 11,
};

// Someone whose worry is about fire shouldn't watch their note go up in flames.
export const aboutFire = (text: string) =>
  /\b(fire|firem[ae]n|flam(e|ing)|burn|smok|arson|ash(es)?\b|scald|blaz|explo|volcano|candle|alarm|oven|cooker|stove|heat|dragon)/.test(
    plain(text),
  );

const konami = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight"];
export function secretKeys() {
  const code = [...konami, "b", "a"];
  let at = 0;
  return (key: string) => {
    const k = key.length === 1 ? key.toLowerCase() : key;
    // A third "up" still leaves two in a row, so the code can start from there.
    at = k === code[at] ? at + 1 : k === "ArrowUp" ? Math.min(2, at === 2 ? 2 : 1) : 0;
    if (at < code.length) return false;
    at = 0;
    return true;
  };
}

export type Season = "christmas" | "snow" | "newyear" | "love" | "spooky" | "bonfire" | null;
export function season(date: Date): Season {
  const day = (date.getMonth() + 1) * 100 + date.getDate();
  if (day === 1231 || day === 101) return "newyear";
  if (day >= 1201 && day <= 1226) return "christmas";
  if (day >= 1227 || day <= 106) return "snow";
  if (day === 214) return "love";
  if (day >= 1025 && day <= 1031) return "spooky";
  if (day >= 1104 && day <= 1106) return "bonfire";
  return null;
}
