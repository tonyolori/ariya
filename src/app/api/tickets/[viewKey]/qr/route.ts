import type { NextRequest } from "next/server";

import { LIMITS } from "@/lib/constants";
import { ticketByViewKey } from "@/server/orders-view";
import { qrToken } from "@/server/tickets";

const WINDOW_MS = LIMITS.qrWindowSeconds * 1000;
// A token is only good for a minute: no cache may keep one.
const NO_STORE = { "Cache-Control": "no-store" };

/** The ticket's QR token for this window, how long until the next one, and when it was used. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/tickets/[viewKey]/qr">) {
  const { viewKey } = await ctx.params;
  const ticket = await ticketByViewKey(viewKey);
  if (!ticket) return Response.json({ error: "not_found" }, { status: 404, headers: NO_STORE });

  const now = new Date();
  return Response.json(
    {
      token: qrToken(ticket.id, now),
      refreshInMs: WINDOW_MS - (now.getTime() % WINDOW_MS),
      checkedIn: ticket.checkedInAt !== null,
      checkedInAt: ticket.checkedInAt?.toISOString() ?? null,
    },
    { headers: NO_STORE },
  );
}
