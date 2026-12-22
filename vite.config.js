import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";

// Resolve per HTML request in development and once at production build time.
export default defineConfig({
  plugins: [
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
