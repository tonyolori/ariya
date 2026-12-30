// What "tickets left" means, shared by checkout and search so the two cannot drift.
import { and, eq, gt, sql, type SQL } from "drizzle-orm";

import { orders, ticketTiers } from "@/server/db/schema";

/** An active hold is a pending order that has not expired. */
export function activeHold(match: SQL, now: Date): SQL {
  return and(match, eq(orders.status, "pending"), gt(orders.expiresAt, now))!;
}

/**
 * Tickets neither sold nor held, for the `ticket_tiers` row of the surrounding query.
 * One expression, so `sold` and the holds are read from the same snapshot.
 */
export function unclaimedTickets(now: Date): SQL {
  const held = sql`SELECT coalesce(sum(${orders.quantity}), 0) FROM ${orders}
    WHERE ${activeHold(eq(orders.tierId, ticketTiers.id), now)}`;
  return sql`${ticketTiers.capacity} - ${ticketTiers.sold} - (${held})`;
}
