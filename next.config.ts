import { execSync } from "node:child_process";
import type { NextConfig } from "next";
import { assetVersions } from "./scripts/fingerprint.mjs";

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

// Files in public/ have fixed names, so Next would have browsers ask again on every visit.
const cache = (value: string) => [{ key: "Cache-Control", value: `public, ${value}` }];
const hours = cache("max-age=14400, stale-while-revalidate=604800");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: commitCount(), NEXT_PUBLIC_ASSET_VERSIONS: JSON.stringify(assetVersions()) },
  // The dev server is reached from other devices, not just localhost; without
  // this Next blocks HMR and /_next/* asset requests. More hosts go in .env.local.
  allowedDevOrigins: ["bagels-dev", ...(process.env.DEV_ORIGINS?.split(",").filter(Boolean) ?? [])],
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
  // Where the new look was tried out, for anyone who kept the link.
  redirects: async () => [{ source: "/demo", destination: "/", permanent: false }],
  headers: async () => [
    { source: "/img/:file*", headers: hours },
    { source: "/rig/:file*", headers: hours },
    { source: "/audio/:file*", headers: hours },
    // Cloudflare would otherwise hold on to an old one (see src/offline/worker.js).
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    { source: "/english.tar.gz", headers: cache("max-age=2592000") },
  ],
};

export default nextConfig;
