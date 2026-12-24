// Put the film together: node scripts/film-mix.mjs <folder from film.mjs> <out.mp4> [ffmpeg]
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { script } from "./film-script.mjs";

const [folder, out, ffmpeg = "ffmpeg"] = process.argv.slice(2);
if (!folder || !out) throw new Error("Usage: node scripts/film-mix.mjs <folder> <out.mp4> [ffmpeg]");
const { fps, duration } = script,
  last = readdirSync(folder)
    .filter((name) => name.startsWith("sounds-"))
    .sort()
    .at(-1);
if (!last) throw new Error("No sounds.json there");
/** @type {{at: number, file: string, rate: number, gain: number}[]} */
const sounds = JSON.parse(readFileSync(path.join(folder, last), "utf8")).filter(
  (/** @type {{at: number}} */ s) => s.at < duration,
);
// One tune fades into the other, and both make way for his voice, as on the page.
const music = sounds.filter((s) => s.file.includes("/music-")),
  voices = sounds.filter((s) => /\/(hello|reply)-/.test(s.file)),
  inputs = [],
  filters = [];
for (const [i, s] of sounds.entries()) {
  const tune = music.indexOf(s),
    from = Math.max(0, s.at);
  inputs.push("-i", path.join("public", s.file));
  let chain = `[${i + 1}:a]aresample=48000,asetrate=${Math.round(48000 * s.rate)},aresample=48000,aformat=channel_layouts=stereo`;
  if (tune >= 0) {
    const next = music[tune + 1],
      until = next ? next.at + 2 : duration;
    const ducked = voices.map((v) => `between(t+${from},${v.at},${v.at + 3})`).join("+") || "0";
    chain += `,atrim=0:${until - from},volume='if(${ducked},.13,.22)':eval=frame,afade=t=in:d=0.8,afade=t=out:st=${until - from - 2}:d=2`;
  } else chain += `,volume=${s.gain}`;
  filters.push(`${chain},adelay=${Math.round(from * 1000)}:all=1[a${i}]`);
}
filters.push(
  `${sounds.map((_, i) => `[a${i}]`).join("")}amix=inputs=${sounds.length}:normalize=0:duration=longest,apad,atrim=0:${duration},loudnorm=I=-14:TP=-1.5:LRA=11,aresample=192000,volume=1.18,alimiter=limit=0.76:level=0,aresample=48000,afade=t=out:st=${duration - 1.2}:d=1.2[mix]`,
);
const { status } = spawnSync(
  ffmpeg,
  [
    ...["-nostdin", "-y", "-v", "warning", "-framerate", String(fps), "-i", path.join(folder, "%05d.jpg"), ...inputs],
    ...[
      "-filter_complex",
      [`[0:v]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[picture]`, ...filters].join(";"),
      "-map",
      "[picture]",
      "-map",
      "[mix]",
      "-t",
      String(duration),
    ],
    ...["-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-color_range", "tv"],
    ...["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"],
    ...["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out],
  ],
  { stdio: "inherit" },
);
process.exit(status ?? 1);
