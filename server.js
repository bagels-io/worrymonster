import { createServer } from "node:http";
import sirv from "sirv";
const serve = sirv("dist", { etag: true });
createServer((req, res) => {
  if (req.url === "/up") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("ok");
    return;
  }
  serve(req, res);
}).listen(Number(process.env.PORT || 3301), "127.0.0.1");
