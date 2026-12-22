import { execSync } from "node:child_process";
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

// Files in public/ have fixed names, so Next would have browsers ask again on every visit.
const cache = (value: string) => [{ key: "Cache-Control", value: `public, ${value}` }];
const hours = cache("max-age=14400, stale-while-revalidate=604800");

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: commitCount() },
  // The dev server is reached over Tailscale from other devices, not just
  // localhost; without this Next blocks HMR and /_next/* asset requests.
  allowedDevOrigins: ["bagels-dev", "bagels-dev.tail594603.ts.net"],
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
