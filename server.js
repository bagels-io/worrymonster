import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import { createCounter } from "./counter.js";
const serve = sirv("dist", { etag: true });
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
