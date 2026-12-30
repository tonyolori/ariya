import { eq, sql } from "drizzle-orm";

import { db, withTransaction, type Tx } from "@/server/db/client";
import { orders, ticketTiers, tickets } from "@/server/db/schema";
import { availableFor } from "@/server/inventory";
import { getPaymentProvider, type Verification } from "@/server/payments/provider";
import { issueTickets } from "@/server/tickets";

export type ConfirmResult =
  | { status: "paid"; ticketViewKeys: string[] }
  | { status: "paid_unfulfilled" }
  | { status: "failed" }
  | { status: "pending" };

type Settlement = { result: ConfirmResult; refundDue: boolean };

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

  const { result, refundDue } = await withTransaction(
    (tx) => settle(tx, reference, verification, now),
    { isolationLevel: "read committed" },
  );

  // After commit, and only from the call that settled the order as money to give back.
  if (refundDue) {
    try {
      await provider.refund(reference);
    } catch (error) {
      console.error(`Refund failed for order ${reference}`, error);
    }
  }
  return result;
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
  if (!holdsSeats && (await availableFor(order.tierId, tx, at)) < order.quantity) {
    await setStatus({ status: "paid_unfulfilled", paidAt: at });
    return done({ status: "paid_unfulfilled" }, totalKobo > 0);
  }

  await tx
    .update(ticketTiers)
    .set({ sold: sql`${ticketTiers.sold} + ${order.quantity}` })
    .where(eq(ticketTiers.id, order.tierId));
  await setStatus({ status: "paid", paidAt: at });
  return done({ status: "paid", ticketViewKeys: await issueTickets(tx, order.id) });
}
