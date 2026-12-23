import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";

// The version in the corner: the number of commits, read at build time.
function commitCount() {
  let count = process.env.COMMIT_COUNT;
  if (!count) {
    try {
      count = execSync("git rev-list --count HEAD", { stdio: ["ignore", "pipe", "ignore"] })
        .toString()
        .trim();
    } catch {}
  }
  return count && /^\d+$/.test(count) ? `v${count}` : "dev";
}

// A fingerprint of each folder's files, for the addresses made in src/lib/asset.ts.
function fingerprint(folder: string) {
  const hash = createHash("sha256");
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  for (const path of files.map((f) => join(f.parentPath, f.name)).sort()) hash.update(path).update(readFileSync(path));
  return hash.digest("hex").slice(0, 10);
}
const versions = Object.fromEntries(["rig", "img", "audio"].map((f) => [f, fingerprint(`public/${f}`)]));

// Files in public/ have fixed names, so Next would have browsers ask again on every visit.
const cache = (value: string) => [{ key: "Cache-Control", value: `public, ${value}` }];
const hours = cache("max-age=14400, stale-while-revalidate=604800");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: commitCount(), NEXT_PUBLIC_ASSET_VERSIONS: JSON.stringify(versions) },
  // The dev server is reached over Tailscale from other devices, not just
  // localhost; without this Next blocks HMR and /_next/* asset requests.
  allowedDevOrigins: ["bagels-dev", "bagels-dev.tail594603.ts.net"],
  // Allows the ?v= on the logo.
  images: { localPatterns: [{ pathname: "/img/**" }] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  headers: async () => [
    { source: "/img/:file*", headers: hours },
    { source: "/rig/:file*", headers: hours },
    { source: "/audio/:file*", headers: hours },
    { source: "/english.tar.gz", headers: cache("max-age=2592000") },
  ],
};

export default nextConfig;
