// What a demo organizer sees of their own events. Every read is scoped to the session's
// organizer and sandbox, so an id from elsewhere reads as not found.
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/server/db/client";
import { events, orders, ticketTiers } from "@/server/db/schema";
import type { DemoSession } from "@/server/sandbox";
import { checkInStats } from "@/server/tickets";

export type TierSales = {
  id: string;
  name: string;
  priceKobo: number;
  capacity: number;
  /** Paid-for tickets; holds are not sales. */
  sold: number;
  /** Paid orders only. */
  revenueKobo: number;
};

export type OrganizerEvent = {
  id: string;
  slug: string;
  title: string;
  category: string;
  venue: string;
  area: string;
  startsAt: Date;
  endsAt: Date;
  status: "draft" | "published";
  tiers: TierSales[];
  sold: number;
  capacity: number;
  revenueKobo: number;
  checkIns: { checkedIn: number; sold: number };
};

type Owner = Pick<DemoSession, "sandboxId" | "organizerId">;

const idSchema = z.guid();

const ownedBy = ({ organizerId, sandboxId }: Owner) =>
  and(eq(events.organizerId, organizerId), eq(events.sandboxId, sandboxId));

const eventColumns = {
  id: events.id,
  slug: events.slug,
  title: events.title,
  category: events.category,
  venue: events.venue,
  area: events.area,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  status: events.status,
};

type EventRow = Omit<OrganizerEvent, "tiers" | "sold" | "capacity" | "revenueKobo" | "checkIns">;

/** `eq` keeps the outer tier's column table-qualified inside the subquery. */
const paidRevenue = sql<number>`(SELECT coalesce(sum(${orders.amountKobo}), 0) FROM ${orders}
  WHERE ${eq(orders.tierId, ticketTiers.id)} AND ${orders.status} = 'paid')`.mapWith(Number);

/** Adds tier sales and check-ins to events already known to be the owner's. */
async function withSales(rows: EventRow[]): Promise<OrganizerEvent[]> {
  if (!rows.length) return [];
  const tiers = await db
    .select({
      id: ticketTiers.id,
      eventId: ticketTiers.eventId,
      name: ticketTiers.name,
      priceKobo: ticketTiers.priceKobo,
      capacity: ticketTiers.capacity,
      sold: ticketTiers.sold,
      revenueKobo: paidRevenue,
    })
    .from(ticketTiers)
    .where(
      inArray(
        ticketTiers.eventId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(ticketTiers.priceKobo), asc(ticketTiers.name));
  // Only ever called with owned events: checkInStats itself has no owner scope.
  const stats = await Promise.all(rows.map((row) => checkInStats(row.id)));

  return rows.map((row, index) => {
    const own = tiers
      .filter((tier) => tier.eventId === row.id)
      .map(({ id, name, priceKobo, capacity, sold, revenueKobo }) => ({ id, name, priceKobo, capacity, sold, revenueKobo }));
    const total = (key: "sold" | "capacity" | "revenueKobo") =>
      own.reduce((sum, tier) => sum + tier[key], 0);
    return {
      ...row,
      tiers: own,
      sold: total("sold"),
      capacity: total("capacity"),
      revenueKobo: total("revenueKobo"),
      checkIns: stats[index],
    };
  });
}

/** The sandbox's events, soonest first, with sales by tier and check-ins. */
export async function organizerEvents(owner: Owner): Promise<OrganizerEvent[]> {
  const rows = await db
    .select(eventColumns)
    .from(events)
    .where(ownedBy(owner))
    .orderBy(asc(events.startsAt), asc(events.id));
  return withSales(rows);
}

/** One of the sandbox's events, or null for anyone else's, a public one or a bad id. */
export async function organizerEvent(owner: Owner, eventId: string): Promise<OrganizerEvent | null> {
  // Postgres errors on a malformed uuid.
  if (!idSchema.safeParse(eventId).success) return null;
  const rows = await db
    .select(eventColumns)
    .from(events)
    .where(and(eq(events.id, eventId), ownedBy(owner)));
  const [event] = await withSales(rows);
  return event ?? null;
}
