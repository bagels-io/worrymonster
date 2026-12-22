import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import { createCounter } from "./counter.js";

// Resolve per HTML request in development and once at production build time.
export default defineConfig({
  // Keep the last build's files: the running server still serves them during a
  // deploy, and so do pages opened before it. deploy.sh clears out old ones.
  build: { emptyOutDir: false },
  plugins: [
    {
      name: "worry-count",
      configureServer(server) {
        server.middlewares.use(
          "/api/count",
          createCounter(process.env.COUNT_FILE || "data/total.json"),
        );
      },
    },
    {
      name: "commit-count",
      transformIndexHtml(html) {
        let count = process.env.COMMIT_COUNT;
        if (!count) {
          try {
            count = execFileSync("git", ["rev-list", "--count", "HEAD"], {
              encoding: "utf8",
              stdio: ["ignore", "pipe", "ignore"],
            }).trim();
          } catch {
            count = "";
          }
        }
        return html.replace(
          "<!--version-->",
          /^\d+$/.test(count) ? "v" + count : "dev",
        );
      },
    },
  ],
});
