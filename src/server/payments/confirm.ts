import { eq, sql } from "drizzle-orm";

import { env } from "@/lib/env";
import { db, withTransaction, type Tx } from "@/server/db/client";
import { events, orders, ticketTiers, tickets } from "@/server/db/schema";
import { sendTicketEmail, type EmailOutcome } from "@/server/email";
import { availableFor } from "@/server/inventory";
import { getPaymentProvider, type Verification } from "@/server/payments/provider";
import { issueTickets } from "@/server/tickets";

export type ConfirmResult =
  /** `email` is present only on the call that first turned the order paid. */
  | { status: "paid"; ticketViewKeys: string[]; email?: EmailOutcome }
  | { status: "paid_unfulfilled" }
  | { status: "failed" }
  | { status: "pending" };

type Order = typeof orders.$inferSelect;

/** `newlyPaid` is the order, if this settlement is the one that turned it paid. */
type Settlement = { result: ConfirmResult; refundDue: boolean; newlyPaid?: Order };

/**
 * Final states: nothing the provider says can change them. `paidAt` is set once money arrives,
 * so a failed order that has it was paid the wrong amount and has been sent for refund.
 */
function isSettled(order: { status: string; paidAt: Date | null }): boolean {
  if (order.status === "failed") return order.paidAt !== null;
  return order.status === "paid" || order.status === "paid_unfulfilled";
}

/**
 * Turns a paid order into tickets. Safe to call any number of times, concurrently.
 * `skipVerify` is for free orders, which the provider never hears about.
 */
export async function confirmOrder(
  reference: string,
  now?: Date,
  opts: { skipVerify?: boolean } = {},
): Promise<ConfirmResult> {
  const [found] = await db
    .select({ status: orders.status, paidAt: orders.paidAt })
    .from(orders)
    .where(eq(orders.paymentReference, reference));
  if (!found) return { status: "failed" };

  const provider = getPaymentProvider();
  // Asked before the transaction, so a slow provider never holds row locks.
  const verification =
    opts.skipVerify || isSettled(found) ? null : await provider.verify(reference);

  const { result, refundDue, newlyPaid } = await withTransaction(
    (tx) => settle(tx, reference, verification, now),
    { isolationLevel: "read committed" },
  );

  // After commit, and only from the call that settled the order as money to give back.
  if (refundDue) {
    let refund: "requested" | "failed" = "requested";
    try {
      await provider.refund(reference);
    } catch (error) {
      refund = "failed";
      console.error(`Refund failed for order ${reference}`, error);
    }
    // Recorded so the order page never claims a refund that was not started.
    await db
      .update(orders)
      .set({ refundStatus: refund })
      .where(eq(orders.paymentReference, reference))
      .catch((error: unknown) => console.error(`Could not record refund for ${reference}`, error));
  }
  // After commit too, so email can neither hold row locks nor undo the purchase.
  if (newlyPaid && result.status === "paid") {
    return { ...result, email: await emailTickets(newlyPaid, result.ticketViewKeys) };
  }
  return result;
}

/** Emails the ticket links, unless it is a demo order, and records the outcome. Never throws. */
async function emailTickets(order: Order, viewKeys: string[]): Promise<EmailOutcome> {
  let outcome: EmailOutcome = "failed";
  try {
    const [event] = await db
      .select({
        title: events.title,
        startsAt: events.startsAt,
        sandboxId: events.sandboxId,
        isSeed: events.isSeed,
      })
      .from(events)
      .where(eq(events.id, order.eventId));
    // A sandbox title is a visitor's own text, never to be mailed from our domain.
    if (event.sandboxId !== null) {
      outcome = "skipped_demo";
    } else {
      outcome = await sendTicketEmail({
        to: order.buyerEmail,
        buyerName: order.buyerName,
        eventTitle: event.title,
        startsAt: event.startsAt,
        ticketUrls: viewKeys.map((key) => new URL(`/tickets/${key}`, env.APP_URL).toString()),
        // The buyer's, from when the tickets were held: a webhook comes from the provider.
        ipHash: order.ipHash,
        seedEvent: event.isSeed,
      });
    }
    await db.update(orders).set({ emailStatus: outcome }).where(eq(orders.id, order.id));
  } catch (error) {
    console.error(`Ticket email step failed for order ${order.paymentReference}`, error);
  }
  return outcome;
}

/**
 * Whether a lapsed hold's event can still be sold: published, not yet started, and on the date
 * the buyer chose. A seed event that has rolled forward a week has a new date.
 */
async function stillOnSale(tx: Tx, order: Order, at: Date): Promise<boolean> {
  const [event] = await tx
    .select({ status: events.status, startsAt: events.startsAt })
    .from(events)
    .where(eq(events.id, order.eventId));
  if (!event || event.status !== "published" || event.startsAt <= at) return false;
  return !order.eventStartsAt || order.eventStartsAt.getTime() === event.startsAt.getTime();
}

/** `verification` is null when the provider was not asked. */
async function settle(
  tx: Tx,
  reference: string,
  verification: Verification | null,
  now: Date | undefined,
): Promise<Settlement> {
  const done = (result: ConfirmResult, refundDue = false) => ({ result, refundDue });

  // Lock order is order, then tier. Never the IP lock: placeHold takes that before the tier.
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.paymentReference, reference))
    .for("update");
  if (!order) return done({ status: "failed" });
  if (order.status === "paid") {
    const rows = await tx
      .select({ viewKey: tickets.viewKey })
      .from(tickets)
      .where(eq(tickets.orderId, order.id));
    return done({ status: "paid", ticketViewKeys: rows.map((row) => row.viewKey).sort() });
  }
  if (order.status === "paid_unfulfilled") return done({ status: "paid_unfulfilled" });
  if (isSettled(order)) return done({ status: "failed" });

  // Every change to an order's status or a tier's `sold` happens under the tier lock.
  await tx
    .select({ id: ticketTiers.id })
    .from(ticketTiers)
    .where(eq(ticketTiers.id, order.tierId))
    .for("update");
  const totalKobo = order.amountKobo;
  const setStatus = (values: Partial<typeof orders.$inferInsert>) =>
    tx.update(orders).set(values).where(eq(orders.id, order.id));

  if (!verification) {
    if (totalKobo !== 0) throw new Error("confirmOrder: skipVerify is only for free orders");
  } else {
    if (verification.status === "pending") return done({ status: "pending" });
    if (verification.status === "failed") {
      await setStatus({ status: "failed" });
      return done({ status: "failed" });
    }
    if (verification.amountKobo !== totalKobo) {
      console.error(
        `Order ${reference}: paid ${verification.amountKobo} kobo, expected ${totalKobo}`,
      );
      await setStatus({ status: "failed", paidAt: now ?? new Date() });
      return done({ status: "failed" }, true);
    }
  }

  // Read the clock after the locks: a hold that is live now was live for every earlier buyer.
  const at = now ?? new Date();
  // Only a pending hold has kept its seats; a failed or expired one must find them again.
  // Strictly before, as in inventory: at `expiresAt` someone else may already hold the seats.
  const holdsSeats = order.status === "pending" && at < order.expiresAt;
  if (
    !holdsSeats &&
    (!(await stillOnSale(tx, order, at)) ||
      (await availableFor(order.tierId, tx, at)) < order.quantity)
  ) {
    await setStatus({ status: "paid_unfulfilled", paidAt: at });
    return done({ status: "paid_unfulfilled" }, totalKobo > 0);
  }

  await tx
    .update(ticketTiers)
    .set({ sold: sql`${ticketTiers.sold} + ${order.quantity}` })
    .where(eq(ticketTiers.id, order.tierId));
  await setStatus({ status: "paid", paidAt: at });
  const ticketViewKeys = await issueTickets(tx, order.id);
  return { ...done({ status: "paid", ticketViewKeys }), newlyPaid: order };
}
