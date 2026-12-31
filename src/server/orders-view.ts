// Buyer-facing reads of an order and its tickets. The reference and view keys are unguessable
// capabilities, so whoever holds one may see what it names.
import { asc, eq } from "drizzle-orm";

import type { EmailStatus } from "@/lib/order-status";
import { db } from "@/server/db/client";
import { events, orders, ticketTiers, tickets } from "@/server/db/schema";

type EventPlace = {
  title: string;
  slug: string;
  category: string;
  startsAt: Date;
  endsAt: Date;
  venue: string;
  area: string;
  /** A visitor's sandbox event, seen only by them. */
  isDemo: boolean;
  /** One of Ariya's sample events: its orders are cleared after a day. */
  isSeed: boolean;
};

export type OrderView = {
  reference: string;
  status: "pending" | "paid" | "expired" | "failed" | "paid_unfulfilled";
  quantity: number;
  amountKobo: number;
  buyerName: string;
  buyerEmail: string;
  emailStatus: EmailStatus | null;
  tierName: string;
  event: EventPlace;
  /** In issue order; empty unless the order is paid. */
  ticketViewKeys: string[];
};

export type TicketView = {
  id: string;
  code: string;
  viewKey: string;
  checkedInAt: Date | null;
  tierName: string;
  buyerName: string;
  event: EventPlace;
};

const eventColumns = {
  title: events.title,
  slug: events.slug,
  category: events.category,
  startsAt: events.startsAt,
  endsAt: events.endsAt,
  venue: events.venue,
  area: events.area,
  sandboxId: events.sandboxId,
  isSeed: events.isSeed,
};

type PlaceRow = Omit<EventPlace, "isDemo"> & { sandboxId: string | null };

const toPlace = ({ sandboxId, ...place }: PlaceRow): EventPlace => ({
  ...place,
  isDemo: sandboxId !== null,
});

/** A short code for reading out at the door, from the ticket id. Display only: it grants nothing. */
export function ticketCode(ticketId: string): string {
  const hex = ticketId.replaceAll("-", "").slice(0, 8).toUpperCase();
  return `ARY-${hex.slice(0, 4)}-${hex.slice(4)}`;
}

export async function orderByReference(reference: string): Promise<OrderView | null> {
  const [row] = await db
    .select({
      orderId: orders.id,
      reference: orders.paymentReference,
      status: orders.status,
      quantity: orders.quantity,
      amountKobo: orders.amountKobo,
      buyerName: orders.buyerName,
      buyerEmail: orders.buyerEmail,
      emailStatus: orders.emailStatus,
      tierName: ticketTiers.name,
      event: eventColumns,
    })
    .from(orders)
    .innerJoin(events, eq(events.id, orders.eventId))
    .innerJoin(ticketTiers, eq(ticketTiers.id, orders.tierId))
    .where(eq(orders.paymentReference, reference));
  if (!row) return null;

  const issued =
    row.status === "paid"
      ? await db
          .select({ viewKey: tickets.viewKey })
          .from(tickets)
          .where(eq(tickets.orderId, row.orderId))
          .orderBy(asc(tickets.createdAt), asc(tickets.id))
      : [];
  return {
    reference: row.reference,
    status: row.status,
    quantity: row.quantity,
    amountKobo: row.amountKobo,
    buyerName: row.buyerName,
    buyerEmail: row.buyerEmail,
    emailStatus: row.emailStatus,
    tierName: row.tierName,
    event: toPlace(row.event),
    ticketViewKeys: issued.map((ticket) => ticket.viewKey),
  };
}

export async function ticketByViewKey(viewKey: string): Promise<TicketView | null> {
  const [row] = await db
    .select({
      id: tickets.id,
      viewKey: tickets.viewKey,
      checkedInAt: tickets.checkedInAt,
      tierName: ticketTiers.name,
      buyerName: orders.buyerName,
      event: eventColumns,
    })
    .from(tickets)
    .innerJoin(orders, eq(orders.id, tickets.orderId))
    .innerJoin(ticketTiers, eq(ticketTiers.id, tickets.tierId))
    .innerJoin(events, eq(events.id, tickets.eventId))
    .where(eq(tickets.viewKey, viewKey));
  if (!row) return null;
  return { ...row, code: ticketCode(row.id), event: toPlace(row.event) };
}
