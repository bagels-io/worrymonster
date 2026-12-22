import { connection } from "next/server";
import { addOne, allowed, total } from "@/server/count";

const send = (status: number, data: object) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function answer(count: () => number) {
  try {
    return send(200, { total: count() });
  } catch (err) {
    console.error(err);
    return send(500, { error: "Count unavailable" });
  }
}

export async function GET() {
  await connection();
  return answer(total);
}

// No body: only the fact that a worry was eaten is sent, never the worry.
export async function POST(req: Request) {
  await connection();
  if (req.headers.get("sec-fetch-site") === "cross-site") return send(403, { error: "Not allowed" });
  return answer(() => (allowed(req.headers.get("cf-connecting-ip") ?? "local") ? addOne() : total()));
}
