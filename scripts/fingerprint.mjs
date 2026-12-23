// A fingerprint of each folder of public/ whose files' addresses are made in src/lib/asset.ts. next.config.ts
// puts them in the page and scripts/offline.mjs in the offline worker, so the two always agree.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Every file under a folder, in order. @param {string} folder */
export const filesIn = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name))
    .sort();

/** @param {string} folder */
function fingerprint(folder) {
  const hash = createHash("sha256");
  for (const path of filesIn(folder)) hash.update(path).update(readFileSync(path));
  return hash.digest("hex").slice(0, 10);
}

/** @returns {Record<string, string>} */
export const assetVersions = () =>
  Object.fromEntries(["rig", "img", "audio"].map((f) => [f, fingerprint(`public/${f}`)]));
