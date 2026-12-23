// Runs by itself after every build ("postbuild"): writes public/sw.js, which is src/offline/worker.js
// with the list of files that this build of the page needs.
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { assetVersions, filesIn } from "./fingerprint.mjs";

const code = filesIn(".next/static")
  .filter((f) => !f.endsWith(".map"))
  .map((f) => ({ url: f.replace(".next", "/_next"), file: f }));
// The speech engine is most of the code, and only needed with the speech model. Kept apart (see worker.js).
const isVoice = (/** @type {string} */ file) =>
  file.endsWith(".js") && statSync(file).size > 2e6 && readFileSync(file, "utf8").includes("KaldiRecognizer");
const voice = code.filter((c) => isVoice(c.file)).map((c) => c.url);
if (!voice.length) throw new Error("Can't find the speech engine in .next/static, so voice wouldn't work offline");

const art = Object.entries(assetVersions()).flatMap(([folder, version]) =>
  filesIn(`public/${folder}`).map((f) => `${f.replace("public", "")}?v=${version}`),
);
const icons = filesIn("public/icons").map((f) => f.replace("public", ""));
const files = [
  ...code.map((c) => c.url).filter((url) => !voice.includes(url)),
  ...art,
  ...icons,
  "/favicon.svg",
  "/manifest.webmanifest",
];
const list = { files, voice };
const build = createHash("sha256")
  .update(readFileSync(".next/BUILD_ID"))
  .update(JSON.stringify(list))
  .digest("hex")
  .slice(0, 12);
writeFileSync(
  "public/sw.js",
  `// Made by scripts/offline.mjs from src/offline/worker.js.\nconst BUILD = ${JSON.stringify({ build, ...list })};\n` +
    readFileSync("src/offline/worker.js", "utf8"),
);
console.log(`Offline worker ${build}: ${files.length} files, and ${voice.length} for voice`);
