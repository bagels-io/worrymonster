import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

// Everyone's total. Reads and writes are synchronous so requests never interleave.
export function createCounter(file, { perMinute = 20 } = {}) {
  const read = () => {
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return 0;
      throw error;
    }
    const { total } = JSON.parse(text);
    // Fail rather than restart from zero over a damaged file.
    if (!Number.isSafeInteger(total) || total < 0)
      throw new Error("Invalid total in " + file);
    return total;
  };
  const add = () => {
    const total = read() + 1;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file + ".tmp", JSON.stringify({ total }));
    renameSync(file + ".tmp", file);
    return total;
  };

  // Addresses are held in memory for a minute at most, and never written down.
  let hits = new Map(),
    minute = 0;
  const allowed = (req) => {
    const now = Math.floor(Date.now() / 60000);
    if (now !== minute) {
      minute = now;
      hits = new Map();
    }
    const who = req.headers["cf-connecting-ip"] || req.socket.remoteAddress;
    const seen = (hits.get(who) || 0) + 1;
    hits.set(who, seen);
    return seen <= perMinute;
  };

  return (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === "GET") return send(200, { total: read() });
      if (req.method !== "POST") return send(405, { error: "Not allowed" });
      if (req.headers["sec-fetch-site"] === "cross-site")
        return send(403, { error: "Not allowed" });
      send(200, { total: allowed(req) ? add() : read() });
    } catch (error) {
      console.error(error);
      send(500, { error: "Count unavailable" });
    }
  };
}
