import { and, eq, inArray, lt, lte, sql } from "drizzle-orm";

import { LIMITS } from "@/lib/constants";
import { rollForwardWeeks } from "@/lib/time";
import { db, withTransaction, type Tx } from "@/server/db/client";
import {
  events,
  orders,
  rateCounters,
  sandboxes,
  searchCache,
  searchLogs,
  ticketTiers,
} from "@/server/db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;
const RATE_COUNTER_RETENTION_DAYS = 2;
const readCommitted = { isolationLevel: "read committed" } as const;

export type DailySummary = {
  /** Seed events moved forward. */
  rolled: number;
  /** Visitor orders removed from seed events. */
  reset: number;
  sandboxesDeleted: number;
  holdsExpired: number;
};

const seedEventIds = () =>
  db.select({ id: events.id }).from(events).where(eq(events.isSeed, true));

/** Moves events that have started to their next weekly slot, so tonight's stay listed. */
async function rollSeedEvents(now: Date): Promise<number> {
  const due = await db
    .select({ id: events.id, startsAt: events.startsAt, endsAt: events.endsAt })
    .from(events)
    .where(and(eq(events.isSeed, true), lte(events.startsAt, now)));
  // One millisecond on, so a slot that falls exactly at `now` is not picked again.
  const justAfter = new Date(now.getTime() + 1);
  for (const { id, startsAt, endsAt } of due) {
    const next = rollForwardWeeks(startsAt, justAfter, 0);
    const duration = endsAt.getTime() - startsAt.getTime();
    await db
      .update(events)
      .set({ startsAt: next, endsAt: new Date(next.getTime() + duration) })
      .where(eq(events.id, id));
  }
  return due.length;
}

/**
 * Sets each seed tier to its baseline plus what paid orders still hold. Capped at capacity,
 * so one inconsistent tier cannot fail the whole job. Needs a read committed transaction.
 */
export async function restoreSeedSold(tx: Tx): Promise<void> {
  const tiers = await tx
    .select({ id: ticketTiers.id })
    .from(ticketTiers)
    .where(inArray(ticketTiers.eventId, seedEventIds()))
    .orderBy(ticketTiers.id)
    .for("update");
  if (!tiers.length) return;
  // A separate statement, so it sees whatever was committed while we waited for the locks.
  const paid = sql`SELECT coalesce(sum(${orders.quantity}), 0) FROM ${orders}
    WHERE ${orders.tierId} = ${ticketTiers.id} AND ${orders.status} = 'paid'`;
  await tx
    .update(ticketTiers)
    .set({ sold: sql`least(${ticketTiers.capacity}, ${ticketTiers.baselineSold} + (${paid}))` })
    .where(
      inArray(
        ticketTiers.id,
        tiers.map((tier) => tier.id),
      ),
    );
}

/** Undoes what visitors bought on seed events more than a day ago. Tickets cascade. */
function resetSeedSales(now: Date): Promise<number> {
  return withTransaction(async (tx) => {
    // Lock order is orders, then tiers, as in confirmOrder.
    const removed = await tx
      .delete(orders)
      .where(
        and(
          lt(orders.createdAt, new Date(now.getTime() - DAY_MS)),
          inArray(orders.eventId, seedEventIds()),
        ),
      )
      .returning({ id: orders.id });
    await restoreSeedSold(tx);
    return removed.length;
  }, readCommitted);
}

async function deleteExpiredSandboxes(now: Date): Promise<number> {
  const removed = await db
    .delete(sandboxes)
    .where(lt(sandboxes.expiresAt, now))
    .returning({ id: sandboxes.id });
  return removed.length;
}

function expireHolds(now: Date): Promise<number> {
  return withTransaction(async (tx) => {
    // Lock order is orders, then tiers; a change of order status needs the tier lock.
    const stale = await tx
      .select({ id: orders.id, tierId: orders.tierId })
      .from(orders)
      .where(and(eq(orders.status, "pending"), lte(orders.expiresAt, now)))
      .orderBy(orders.id)
      .for("update");
    if (!stale.length) return 0;
    await tx
      .select({ id: ticketTiers.id })
      .from(ticketTiers)
      .where(
        inArray(
          ticketTiers.id,
          stale.map((order) => order.tierId),
        ),
      )
      .orderBy(ticketTiers.id)
      .for("update");
    await tx
      .update(orders)
      .set({ status: "expired" })
      .where(
        inArray(
          orders.id,
          stale.map((order) => order.id),
        ),
      );
    return stale.length;
  }, readCommitted);
}

async function purgeOldRows(now: Date): Promise<void> {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  await db
    .delete(searchLogs)
    .where(lt(searchLogs.createdAt, daysAgo(LIMITS.searchTextRetentionDays)));
  await db.delete(searchCache).where(lte(searchCache.expiresAt, now));
  await db
    .delete(rateCounters)
    .where(lt(rateCounters.windowStart, daysAgo(RATE_COUNTER_RETENTION_DAYS)));
}

/** The daily cron job. Every step is safe to repeat. */
export async function runDaily(now = new Date()): Promise<DailySummary> {
  const rolled = await rollSeedEvents(now);
  const reset = await resetSeedSales(now);
  const sandboxesDeleted = await deleteExpiredSandboxes(now);
  const holdsExpired = await expireHolds(now);
  await purgeOldRows(now);
  return { rolled, reset, sandboxesDeleted, holdsExpired };
}
