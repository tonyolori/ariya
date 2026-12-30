import type { NextRequest } from "next/server";
import { z } from "zod";

import { getSession } from "@/server/sandbox";
import { checkIn, checkInStats } from "@/server/tickets";

const Scan = z.object({
  // A QR token is under 80 characters; anything far longer is not one.
  token: z.string().trim().min(1).max(200),
  eventId: z.string().max(64),
});

/** The door scanner: checks a ticket in to one of the visitor's own events. */
export async function POST(req: NextRequest): Promise<Response> {
  const session = getSession(req.cookies);
  if (!session) return Response.json({ error: "no_session" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid" }, { status: 400 });
  }
  const scan = Scan.safeParse(body);
  if (!scan.success) return Response.json({ error: "invalid" }, { status: 400 });

  const { token, eventId } = scan.data;
  const outcome = await checkIn({ token, eventId, organizerId: session.organizerId });
  // Someone else's event, or a public one: it does not exist for this visitor, counts included.
  if (outcome.result === "forbidden") return Response.json({ error: "not_found" }, { status: 404 });

  const stats = await checkInStats(eventId);
  return Response.json({ ...outcome, stats });
}
