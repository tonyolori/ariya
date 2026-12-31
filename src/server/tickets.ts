import { createHmac, timingSafeEqual } from "node:crypto";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import { randomKey } from "@/lib/hash";
import { db, type Tx } from "@/server/db/client";
import { events, orders, ticketTiers, tickets } from "@/server/db/schema";

export type CheckInInput = { token: string; eventId: string; organizerId: string; now?: Date };

export type CheckInResult =
  | {
      result: "valid";
      ticket: { tierName: string; buyerName: string };
      /** What an undo must name: this ticket, admitted at this instant. */
      undo: { ticketId: string; checkedInAt: Date };
    }
  | { result: "already_used"; checkedInAt: Date }
  /** `eventTitle` only when the ticket is for another of this organizer's own events. */
  | { result: "wrong_event"; eventTitle?: string }
  | { result: "invalid" }
  | { result: "forbidden" };

const SIGNATURE_LENGTH = 22;
const idSchema = z.guid();

type TicketedOrder = Pick<typeof orders.$inferSelect, "id" | "eventId" | "tierId" | "quantity">;

/** Creates one ticket per seat in the orders, in one insert, and returns their view keys. */
export async function issueTicketsForOrders(tx: Tx, placed: TicketedOrder[]): Promise<string[]> {
  const rows = placed.flatMap(({ id: orderId, eventId, tierId, quantity }) =>
    Array.from({ length: quantity }, () => ({ orderId, eventId, tierId, viewKey: randomKey() })),
  );
  if (rows.length) await tx.insert(tickets).values(rows);
  return rows.map((row) => row.viewKey);
}

/** Creates one ticket per seat in the order and returns their view keys, sorted. */
export async function issueTickets(tx: Tx, orderId: string): Promise<string[]> {
  const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!order) throw new Error(`issueTickets: no order ${orderId}`);
  return (await issueTicketsForOrders(tx, [order])).sort();
}

const qrWindow = (at: Date) => Math.floor(at.getTime() / 1000 / LIMITS.qrWindowSeconds);

function qrSignature(ticketId: string, window: number, secret: string): string {
  return createHmac("sha256", secret)
    .update(`${ticketId}.${window}`)
    .digest("base64url")
    .slice(0, SIGNATURE_LENGTH);
}

/** What the ticket's QR code shows. It changes every window, so a screenshot soon goes stale. */
export function qrToken(ticketId: string, now = new Date(), secret: string = env.QR_SECRET): string {
  const window = qrWindow(now);
  return `${ticketId}.${window}.${qrSignature(ticketId, window, secret)}`;
}

/** The ticket id of a genuine, still fresh token, otherwise null. */
function readQrToken(token: string, now: Date): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [ticketId, windowText, signature] = parts;
  if (!idSchema.safeParse(ticketId).success || !/^\d+$/.test(windowText)) return null;
  const window = Number(windowText);
  const age = qrWindow(now) - window;
  if (age < 0 || age > LIMITS.qrAcceptedPreviousWindows) return null;

  const expected = Buffer.from(qrSignature(ticketId, window, env.QR_SECRET));
  const given = Buffer.from(signature);
  // timingSafeEqual throws on unequal lengths.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return ticketId;
}

async function ownsEvent(organizerId: string, eventId: string): Promise<boolean> {
  if (!idSchema.safeParse(organizerId).success || !idSchema.safeParse(eventId).success) {
    return false;
  }
  const [event] = await db
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.organizerId, organizerId)));
  return event !== undefined;
}

/** Admits a ticket at most once, however many scanners read it at the same moment. */
export async function checkIn(input: CheckInInput): Promise<CheckInResult> {
  const { token, eventId, organizerId, now = new Date() } = input;
  if (!(await ownsEvent(organizerId, eventId))) return { result: "forbidden" };
  const ticketId = readQrToken(token, now);
  if (!ticketId) return { result: "invalid" };

  // The condition and the write are one statement, so only one scan can match.
  const [used] = await db
    .update(tickets)
    .set({ checkedInAt: now })
    .where(
      and(eq(tickets.id, ticketId), eq(tickets.eventId, eventId), isNull(tickets.checkedInAt)),
    )
    .returning({ id: tickets.id, orderId: tickets.orderId, tierId: tickets.tierId });

  if (used) {
    const [ticket] = await db
      .select({ tierName: ticketTiers.name, buyerName: orders.buyerName })
      .from(orders)
      .innerJoin(ticketTiers, eq(ticketTiers.id, used.tierId))
      .where(eq(orders.id, used.orderId));
    return { result: "valid", ticket, undo: { ticketId: used.id, checkedInAt: now } };
  }

  const [ticket] = await db
    .select({
      eventId: tickets.eventId,
      checkedInAt: tickets.checkedInAt,
      eventTitle: events.title,
      organizerId: events.organizerId,
    })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .where(eq(tickets.id, ticketId));
  if (!ticket) return { result: "invalid" };
  // Postgres returns ids in lower case, whatever case the caller used.
  if (ticket.eventId !== eventId.toLowerCase()) {
    // Another organizer's event stays unnamed: its title isn't this visitor's to see.
    return ticket.organizerId === organizerId
      ? { result: "wrong_event", eventTitle: ticket.eventTitle }
      : { result: "wrong_event" };
  }
  return { result: "already_used", checkedInAt: ticket.checkedInAt! };
}

export type UndoCheckInInput = {
  ticketId: string;
  eventId: string;
  organizerId: string;
  /** The instant the scan admitted the ticket, as the check-in returned it. */
  checkedInAt: Date;
  now?: Date;
};

/**
 * Reopens a ticket admitted by mistake, within LIMITS.checkInUndoSeconds. One conditional
 * statement, scoped to the organizer's own event, this ticket and this exact admission: a
 * ticket re-admitted since (a later checked_in_at) is never reopened, and of two undos only
 * one matches.
 */
export async function undoCheckIn(input: UndoCheckInInput): Promise<"undone" | "too_late" | "not_found"> {
  const { ticketId, eventId, organizerId, checkedInAt, now = new Date() } = input;
  if (!idSchema.safeParse(ticketId).success || !(await ownsEvent(organizerId, eventId))) return "not_found";
  if (now.getTime() - checkedInAt.getTime() > LIMITS.checkInUndoSeconds * 1000) return "too_late";
  const reopened = await db
    .update(tickets)
    .set({ checkedInAt: null })
    .where(
      and(
        eq(tickets.id, ticketId),
        eq(tickets.eventId, eventId),
        eq(tickets.checkedInAt, checkedInAt),
        inArray(
          tickets.eventId,
          db.select({ id: events.id }).from(events).where(eq(events.organizerId, organizerId)),
        ),
      ),
    )
    .returning({ id: tickets.id });
  return reopened.length ? "undone" : "not_found";
}

/** `sold` is the number of tickets issued for the event. */
export async function checkInStats(eventId: string): Promise<{ checkedIn: number; sold: number }> {
  if (!idSchema.safeParse(eventId).success) return { checkedIn: 0, sold: 0 };
  const [stats] = await db
    .select({ checkedIn: count(tickets.checkedInAt), sold: count() })
    .from(tickets)
    .where(eq(tickets.eventId, eventId));
  return stats;
}
