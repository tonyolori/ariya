import type { NextRequest } from "next/server";
import { z } from "zod";

import { getSession } from "@/server/sandbox";
import { checkInStats, undoCheckIn } from "@/server/tickets";

const Undo = z.object({
  ticketId: z.string().max(64),
  eventId: z.string().max(64),
  checkedInAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
});

/** Takes back the scanner's last check-in, for a guest let in by mistake. */
export async function POST(req: NextRequest): Promise<Response> {
  const session = getSession(req.cookies);
  if (!session) return Response.json({ error: "no_session" }, { status: 401 });

  const body = Undo.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid" }, { status: 400 });

  const outcome = await undoCheckIn({ ...body.data, organizerId: session.organizerId });
  if (outcome === "not_found") return Response.json({ error: "not_found" }, { status: 404 });
  if (outcome === "too_late") return Response.json({ error: "too_late" }, { status: 409 });
  return Response.json({ result: "undone", stats: await checkInStats(body.data.eventId) });
}
