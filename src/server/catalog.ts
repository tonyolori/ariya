// What attendees may see of events and tiers. Every read goes through visibleEventsWhere.
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/server/db/client";
import { events, ticketTiers } from "@/server/db/schema";
import { visibleEventsWhere, type Viewer } from "@/server/search/retrieve";

const idSchema = z.guid();

/** Whether the tier belongs to an event the viewer may see, and so may buy. */
export async function tierVisibleTo(tierId: string, viewer: Viewer, now = new Date()): Promise<boolean> {
  // Postgres errors on a malformed uuid.
  if (!idSchema.safeParse(tierId).success) return false;
  const [tier] = await db
    .select({ id: ticketTiers.id })
    .from(ticketTiers)
    .innerJoin(events, eq(events.id, ticketTiers.eventId))
    .where(and(eq(ticketTiers.id, tierId), visibleEventsWhere(viewer, now)));
  return tier !== undefined;
}
