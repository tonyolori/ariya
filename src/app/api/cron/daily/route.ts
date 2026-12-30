import { timingSafeEqual } from "node:crypto";

import { env } from "@/lib/env";
import { runDaily } from "@/server/maintenance";

/** Vercel sends the secret as a bearer token. */
function authorised(req: Request): boolean {
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(req: Request): Promise<Response> {
  if (!authorised(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await runDaily());
}
