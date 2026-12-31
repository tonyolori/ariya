// What attendees may see of events and tiers. Every read goes through visibleEventsWhere.
import { and, asc, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { tierAvailability } from "@/lib/availability-label";
import type { Area, Category } from "@/lib/constants";
import { unclaimedTickets } from "@/server/availability";
import { db } from "@/server/db/client";
import { events, ticketTiers } from "@/server/db/schema";
import { visibleEventsWhere, type Viewer } from "@/server/search/retrieve";

export type EventSummary = {
  id: string;
  slug: string;
  title: string;
  venue: string;
  area: string;
  category: string;
  startsAt: Date;
  /** The cheapest tier with tickets left; null when the event is sold out. */
  minPriceKobo: number | null;
  soldOut: boolean;
  /** Under a tenth of all its tickets are left: the one honest "Selling fast". */
  fewLeft: boolean;
  /** Only the owning sandbox can see the event at all. */
  ownedBySandbox: boolean;
};

export type TierDetail = {
  id: string;
  name: string;
  priceKobo: number;
  capacity: number;
  /** Neither sold nor held. */
  remaining: number;
};

export type EventDetail = EventSummary & {
  description: string;
  tags: string[];
  endsAt: Date;
  tiers: TierDetail[];
};

const idSchema = z.guid();
const UPCOMING_LIMIT = 60;
const FEATURE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The cheapest tier of the outer event that still has tickets, or null. `eq` keeps the
 * column references table-qualified: in a select list, raw `${column}` renders unqualified.
 */
const cheapestLeft = (now: Date) =>
  sql<number | null>`(SELECT min(${ticketTiers.priceKobo}) FROM ${ticketTiers}
    WHERE ${eq(ticketTiers.eventId, events.id)} AND ${unclaimedTickets(now)} > 0)`;

/** Totals over every tier of the outer event; a tier oversold by holds counts as empty. */
const tierTotals = (now: Date) => ({
  capacity: sql<number>`(SELECT coalesce(sum(${ticketTiers.capacity}), 0) FROM ${ticketTiers}
    WHERE ${eq(ticketTiers.eventId, events.id)})`.mapWith(Number),
  remaining: sql<number>`(SELECT coalesce(sum(greatest(${unclaimedTickets(now)}, 0)), 0)
    FROM ${ticketTiers} WHERE ${eq(ticketTiers.eventId, events.id)})`.mapWith(Number),
});

/** Paid tickets over capacity: how well the event is selling, holds aside. */
const soldShare = sql`(SELECT coalesce(sum(${ticketTiers.sold})::float
    / nullif(sum(${ticketTiers.capacity}), 0), 0) FROM ${ticketTiers}
    WHERE ${eq(ticketTiers.eventId, events.id)})`;

const summaryColumns = (now: Date) => ({
  id: events.id,
  slug: events.slug,
  title: events.title,
  venue: events.venue,
  area: events.area,
  category: events.category,
  startsAt: events.startsAt,
  minPriceKobo: cheapestLeft(now),
  owned: isNotNull(events.sandboxId).mapWith(Boolean),
  totals: tierTotals(now),
});

type SummaryRow = {
  minPriceKobo: number | null;
  owned: boolean;
  totals: { capacity: number; remaining: number };
} & Omit<EventSummary, "minPriceKobo" | "soldOut" | "fewLeft" | "ownedBySandbox">;

function toSummary({ minPriceKobo, owned, totals, ...row }: SummaryRow): EventSummary {
  const price = minPriceKobo === null ? null : Number(minPriceKobo);
  return {
    ...row,
    minPriceKobo: price,
    soldOut: price === null,
    fewLeft: price !== null && tierAvailability(totals.remaining, totals.capacity).state === "low",
    ownedBySandbox: owned,
  };
}

/** Upcoming events the viewer may see, soonest first, sold-out ones included, optionally in a range. */
export async function upcomingEvents(
  viewer: Viewer,
  filters: { area?: Area; category?: Category; limit?: number; from?: Date; to?: Date } = {},
  now = new Date(),
): Promise<EventSummary[]> {
  const rows = await db
    .select(summaryColumns(now))
    .from(events)
    .where(
      and(
        visibleEventsWhere(viewer, now),
        filters.area && eq(events.area, filters.area),
        filters.category && eq(events.category, filters.category),
        // Starting within the range, end exclusive.
        filters.from && gte(events.startsAt, filters.from),
        filters.to && lt(events.startsAt, filters.to),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(filters.limit ?? UPCOMING_LIMIT);
  // A visible sandbox event is always the viewer's own.
  return rows.map(toSummary);
}

/**
 * The home page's featured event: of those the viewer may see with tickets left, the best seller
 * of the coming week (the sooner on a tie), else the soonest. Null when there is nothing to sell.
 */
export async function featuredEvent(viewer: Viewer, now = new Date()): Promise<EventSummary | null> {
  const withTickets = and(visibleEventsWhere(viewer, now), isNotNull(cheapestLeft(now)));
  const weekEnd = new Date(now.getTime() + FEATURE_WINDOW_MS);
  const [thisWeek] = await db
    .select(summaryColumns(now))
    .from(events)
    .where(and(withTickets, lt(events.startsAt, weekEnd)))
    .orderBy(desc(soldShare), asc(events.startsAt), asc(events.id))
    .limit(1);
  if (thisWeek) return toSummary(thisWeek);

  const [soonest] = await db
    .select(summaryColumns(now))
    .from(events)
    .where(withTickets)
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(1);
  return soonest ? toSummary(soonest) : null;
}

/** The event and its tiers, or null if the viewer may not see it. */
export async function eventBySlug(
  slug: string,
  viewer: Viewer,
  now = new Date(),
): Promise<EventDetail | null> {
  const [row] = await db
    .select({
      ...summaryColumns(now),
      description: events.description,
      tags: events.tags,
      endsAt: events.endsAt,
    })
    .from(events)
    .where(and(eq(events.slug, slug), visibleEventsWhere(viewer, now)));
  if (!row) return null;

  const tiers = await db
    .select({
      id: ticketTiers.id,
      name: ticketTiers.name,
      priceKobo: ticketTiers.priceKobo,
      capacity: ticketTiers.capacity,
      remaining: unclaimedTickets(now).mapWith(Number),
    })
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, row.id))
    .orderBy(asc(ticketTiers.priceKobo), asc(ticketTiers.name));

  const { description, tags, endsAt, ...summary } = row;
  return {
    ...toSummary(summary),
    description,
    tags,
    endsAt,
    tiers: tiers.map((tier) => ({ ...tier, remaining: Math.max(0, tier.remaining) })),
  };
}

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
