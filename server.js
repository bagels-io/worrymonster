import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { createCounter } from "./counter.js";
const serve = sirv("dist", {
  etag: true,
  setHeaders(res, path) {
    res.setHeader(
      "Cache-Control",
      path.startsWith("/assets/")
        ? "public, max-age=31536000, immutable" // Named after their contents
        : path === "/english.tar.gz"
          ? "public, max-age=2592000"
          : /^\/(img|audio|rig)\//.test(path)
            ? "public, max-age=14400, stale-while-revalidate=604800"
            : "no-cache",
    );
  },
});
// data/ is ignored by git, so the total is kept across deploys.
const count = createCounter(
  process.env.COUNT_FILE ||
    fileURLToPath(new URL("./data/total.json", import.meta.url)),
);
createServer((req, res) => {
  if (req.url === "/up") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return;
  }
  if (req.url === "/api/count") return count(req, res);
  serve(req, res);
}).listen(Number(process.env.PORT || 3301), "127.0.0.1");
