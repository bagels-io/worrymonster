// Everyone's total of worries eaten.
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { get, run } from "./db";
import { dataDir } from "./env";

const OldTotal = z.object({ total: z.number().int().nonnegative() });

/** Before SQLite the total lived in data/total.json. Carry it over; the file is left where it is. */
function oldTotal(): number {
  let text;
  try {
    text = readFileSync(path.join(dataDir(), "total.json"), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw err;
  }
  // Throws rather than starting again from zero over a damaged file.
  return OldTotal.parse(JSON.parse(text)).total;
}

export function total(): number {
  const row = get<{ total: number }>("SELECT total FROM eaten WHERE id = 1");
  if (row) return row.total;
  run("INSERT INTO eaten (id, total) VALUES (1, ?) ON CONFLICT DO NOTHING", oldTotal());
  return get<{ total: number }>("SELECT total FROM eaten WHERE id = 1")!.total;
}

export function addOne(): number {
  total(); // makes sure the row is there
  return get<{ total: number }>("UPDATE eaten SET total = total + 1 WHERE id = 1 RETURNING total")!.total;
}

// Addresses are held in memory for a minute at most, and never written down.
const PER_MINUTE = 20;
let hits = new Map<string, number>();
let minute = 0;

/** Whether this visitor may still add to the total this minute. */
export function allowed(who: string, limit = PER_MINUTE): boolean {
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) {
    minute = now;
    hits = new Map();
  }
  const seen = (hits.get(who) ?? 0) + 1;
  hits.set(who, seen);
  return seen <= limit;
}
