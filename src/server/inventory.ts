import { randomBytes } from "node:crypto";
import { and, count, eq, gt, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { LIMITS } from "@/lib/constants";
import { activeHold, unclaimedTickets } from "@/server/availability";
import { db, withTransaction, type Tx } from "@/server/db/client";
import { events, orders, ticketTiers } from "@/server/db/schema";

export type HoldInput = {
  tierId: string;
  quantity: number;
  buyerName: string;
  buyerEmail: string;
  ipHash: string;
  now?: Date;
};

export type HoldResult =
  | { ok: true; orderId: string; reference: string; amountKobo: number; expiresAt: Date }
  | {
      ok: false;
      reason:
        | "sold_out"
        | "not_enough"
        | "too_many_holds"
        | "invalid_quantity"
        | "invalid_buyer"
        | "event_unavailable"
        | "daily_limit";
    };

const idSchema = z.guid();
const DAY_MS = 24 * 60 * 60 * 1000;
const quantitySchema = z.int().min(1).max(LIMITS.maxTicketsPerOrder);
const buyerSchema = z.object({
  // Cut by code point, so the limit never leaves half a character behind.
  // Postgres rejects null bytes in text.
  buyerName: z
    .string()
    .refine((name) => !name.includes("\u0000"))
    .transform((name) =>
      Array.from(name.trim()).slice(0, LIMITS.buyerNameMaxLength).join("").trimEnd(),
    )
    .pipe(z.string().min(1)),
  buyerEmail: z.string().trim().pipe(z.email()),
});

async function unclaimed(executor: Tx | typeof db, tierId: string, now: Date): Promise<number> {
  const [tier] = await executor
    .select({ available: unclaimedTickets(now).mapWith(Number) })
    .from(ticketTiers)
    .where(eq(ticketTiers.id, tierId));
  return tier ? Math.max(0, tier.available) : 0;
}

export async function availableFor(tierId: string, tx?: Tx, now = new Date()): Promise<number> {
  if (!idSchema.safeParse(tierId).success) return 0;
  return unclaimed(tx ?? db, tierId, now);
}

/**
 * Tickets this address has bought or holds from the last 24 hours, free or paid. Free orders
 * confirm in the same request, so holds alone would never limit them.
 */
async function ticketsToday(tx: Tx, ipHash: string, free: boolean, now: Date): Promise<number> {
  const [{ total }] = await tx
    .select({ total: sql<number>`coalesce(sum(${orders.quantity}), 0)`.mapWith(Number) })
    .from(orders)
    .where(
      and(
        eq(orders.ipHash, ipHash),
        gt(orders.createdAt, new Date(now.getTime() - DAY_MS)),
        free ? eq(orders.amountKobo, 0) : gt(orders.amountKobo, 0),
        or(inArray(orders.status, ["paid", "paid_unfulfilled"]), activeHold(sql`true`, now)),
      ),
    );
  return total;
}

export async function placeHold(input: HoldInput): Promise<HoldResult> {
  const { tierId, quantity, ipHash } = input;
  // A programmer error, not a business outcome: the per-IP cap would silently lump buyers together.
  if (typeof ipHash !== "string" || ipHash.length !== LIMITS.ipHashLength) {
    throw new Error(`placeHold: ipHash must be ${LIMITS.ipHashLength} characters`);
  }
  if (!quantitySchema.safeParse(quantity).success) {
    return { ok: false, reason: "invalid_quantity" };
  }
  const buyer = buyerSchema.safeParse(input);
  if (!buyer.success) return { ok: false, reason: "invalid_buyer" };
  if (!idSchema.safeParse(tierId).success) return { ok: false, reason: "event_unavailable" };

  // Read committed is pinned: statements after the locks must see what earlier holders committed.
  return withTransaction(async (tx) => {
    // Lock order is always IP, then tier. The IP lock makes the per-IP cap hold across tiers;
    // the tier row lock stops two buyers claiming the same tickets. Both last until commit.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`hold-ip:${ipHash}`}))`);
    const [tier] = await tx
      .select({
        eventId: events.id,
        status: events.status,
        startsAt: events.startsAt,
        priceKobo: ticketTiers.priceKobo,
      })
      .from(ticketTiers)
      .innerJoin(events, eq(events.id, ticketTiers.eventId))
      .where(eq(ticketTiers.id, tierId))
      .for("update", { of: ticketTiers });

    // Read the clock after the locks, so time spent queueing does not eat into the hold.
    const now = input.now ?? new Date();
    if (!tier || tier.status !== "published" || tier.startsAt <= now) {
      return { ok: false, reason: "event_unavailable" };
    }

    // Separate statements from the locking one: under read committed, each sees
    // everything committed by whoever held the locks before us.
    const available = await unclaimed(tx, tierId, now);
    if (available < quantity) {
      return { ok: false, reason: available === 0 ? "sold_out" : "not_enough" };
    }
    const [{ holds }] = await tx
      .select({ holds: count() })
      .from(orders)
      .where(activeHold(eq(orders.ipHash, ipHash), now));
    if (holds >= LIMITS.maxActiveHoldsPerIp) return { ok: false, reason: "too_many_holds" };
    const isFree = tier.priceKobo === 0;
    const limit = isFree ? LIMITS.freeTicketsPerIpPerDay : LIMITS.paidTicketsPerIpPerDay;
    if ((await ticketsToday(tx, ipHash, isFree, now)) + quantity > limit) {
      return { ok: false, reason: "daily_limit" };
    }

    // Paystack allows only alphanumerics, "-", "." and "=" here.
    const reference = `ariya-${randomBytes(12).toString("hex")}`;
    const expiresAt = new Date(now.getTime() + LIMITS.holdTtlMinutes * 60_000);
    const amountKobo = tier.priceKobo * quantity;
    const [order] = await tx
      .insert(orders)
      .values({
        ...buyer.data,
        tierId,
        eventId: tier.eventId,
        quantity,
        amountKobo,
        ipHash,
        expiresAt,
        paymentReference: reference,
        // The hold's own clock, which the daily limits count from.
        createdAt: now,
        eventStartsAt: tier.startsAt,
      })
      .returning({ id: orders.id });
    return { ok: true, orderId: order.id, reference, amountKobo, expiresAt };
  }, { isolationLevel: "read committed" });
}

/** Gives up a pending order, freeing its tickets and its place under the per-IP cap. */
export async function releaseHold(reference: string): Promise<void> {
  await withTransaction(async (tx) => {
    // Lock order is order, then tier, as in confirmOrder.
    const [order] = await tx
      .select({ id: orders.id, tierId: orders.tierId, status: orders.status })
      .from(orders)
      .where(eq(orders.paymentReference, reference))
      .for("update");
    if (order?.status !== "pending") return;
    await tx
      .select({ id: ticketTiers.id })
      .from(ticketTiers)
      .where(eq(ticketTiers.id, order.tierId))
      .for("update");
    await tx.update(orders).set({ status: "failed" }).where(eq(orders.id, order.id));
  }, { isolationLevel: "read committed" });
}
