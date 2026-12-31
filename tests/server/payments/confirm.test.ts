import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ipHash } from "@/lib/hash";
import { db } from "@/server/db/client";
import { events, orders, ticketTiers, tickets } from "@/server/db/schema";
import { availableFor, placeHold } from "@/server/inventory";
import { confirmOrder, type ConfirmResult } from "@/server/payments/confirm";
import { fakePayments, getPaymentProvider } from "@/server/payments/provider";

import { makeEvent, makeTier, resetDb } from "../../helpers/db";

const PRICE = 750_000;

async function newTier(overrides: Parameters<typeof makeTier>[1] = {}) {
  const event = await makeEvent();
  return makeTier(event.id, { capacity: 10, priceKobo: PRICE, ...overrides });
}

async function hold(tierId: string, quantity = 1, buyer = "10.0.0.1") {
  const result = await placeHold({
    tierId,
    quantity,
    buyerName: "Ada Obi",
    buyerEmail: "ada@example.com",
    ipHash: ipHash(buyer),
  });
  if (!result.ok) throw new Error(result.reason);
  return result;
}

/** Puts the hold's expiry in the past, as if the buyer paid too late. */
async function expire(reference: string) {
  await db
    .update(orders)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(orders.paymentReference, reference));
}

async function orderFor(reference: string) {
  const [order] = await db.select().from(orders).where(eq(orders.paymentReference, reference));
  return order;
}

async function soldFor(tierId: string) {
  const [tier] = await db.select().from(ticketTiers).where(eq(ticketTiers.id, tierId));
  return tier.sold;
}

const ticketRows = () => db.select().from(tickets);

/** A result without the email outcome, which only the call that settled the order has. */
const settled = (result: ConfirmResult) =>
  result.status === "paid"
    ? { status: result.status, ticketViewKeys: result.ticketViewKeys }
    : result;

beforeEach(async () => {
  await resetDb();
  fakePayments.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("confirmOrder", () => {
  it("confirms within hold", async () => {
    const tier = await newTier();
    const { reference, orderId } = await hold(tier.id, 3);

    const result = await confirmOrder(reference);

    if (result.status !== "paid") throw new Error(result.status);
    expect(await soldFor(tier.id)).toBe(3);
    const rows = await ticketRows();
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.viewKey).sort()).toEqual(result.ticketViewKeys);
    expect(new Set(result.ticketViewKeys).size).toBe(3);
    expect(rows[0]).toMatchObject({ orderId, tierId: tier.id, eventId: tier.eventId });
    const order = await orderFor(reference);
    expect(order.status).toBe("paid");
    expect(order.paidAt).toBeInstanceOf(Date);
    expect(await availableFor(tier.id)).toBe(7);
  });

  it.each([1, 2, 3, 4, 5])("idempotent under concurrent confirms (run %i)", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id, 2);

    const [first, second] = await Promise.all([
      confirmOrder(reference),
      confirmOrder(reference),
    ]);

    expect(first.status).toBe("paid");
    expect(settled(second)).toEqual(settled(first));
    expect(await ticketRows()).toHaveLength(2);
    expect(await soldFor(tier.id)).toBe(2);
  });

  it("returns the same tickets for a paid order without asking the provider again", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id, 2);
    const first = await confirmOrder(reference);
    const verify = vi.spyOn(getPaymentProvider(), "verify").mockRejectedValue(new Error("down"));

    expect(await confirmOrder(reference)).toEqual(settled(first));
    expect(verify).not.toHaveBeenCalled();
    expect(await soldFor(tier.id)).toBe(2);
  });

  it("late payment with stock left is accepted", async () => {
    // Capacity equals the quantity: the order must not count against itself.
    const tier = await newTier({ capacity: 2 });
    const { reference } = await hold(tier.id, 2);
    await expire(reference);

    expect(await confirmOrder(reference)).toMatchObject({ status: "paid" });
    expect(await soldFor(tier.id)).toBe(2);
    expect(fakePayments.refunds).toEqual([]);
  });

  it("late payment after sell-out → paid_unfulfilled and refund called once", async () => {
    const tier = await newTier({ capacity: 1 });
    const late = await hold(tier.id);
    await expire(late.reference);
    await hold(tier.id, 1, "10.0.0.2");
    const refund = vi.spyOn(getPaymentProvider(), "refund");

    const results = await Promise.all([
      confirmOrder(late.reference),
      confirmOrder(late.reference),
    ]);
    results.push(await confirmOrder(late.reference));

    expect(results).toEqual(Array(3).fill({ status: "paid_unfulfilled" }));
    expect(refund).toHaveBeenCalledExactlyOnceWith(late.reference);
    expect((await orderFor(late.reference)).status).toBe("paid_unfulfilled");
    expect(await soldFor(tier.id)).toBe(0);
    expect(await ticketRows()).toHaveLength(0);
  });

  describe("late payment for an event that is no longer on sale", () => {
    const lateFor = async (change: Partial<typeof events.$inferInsert>) => {
      const tier = await newTier();
      const { reference } = await hold(tier.id);
      await expire(reference);
      await db.update(events).set(change).where(eq(events.id, tier.eventId));
      return { reference, tier };
    };

    it.each([
      ["has started", { startsAt: new Date(Date.now() - 60_000) }],
      ["has been unpublished", { status: "draft" as const }],
      // A seed event rolls forward a week once it has started.
      ["has moved to a new date", { startsAt: new Date("2030-01-11T19:00:00+01:00"), endsAt: new Date("2030-01-11T23:00:00+01:00") }],
    ])("settles paid_unfulfilled and refunds when the event %s", async (_name, change) => {
      const { reference, tier } = await lateFor(change);

      expect(await confirmOrder(reference)).toEqual({ status: "paid_unfulfilled" });
      expect(fakePayments.refunds).toEqual([reference]);
      expect(await soldFor(tier.id)).toBe(0);
      expect(await ticketRows()).toHaveLength(0);
    });

    it("still confirms a payment inside the hold, whatever has changed since", async () => {
      const tier = await newTier();
      const { reference } = await hold(tier.id);
      await db
        .update(events)
        .set({ startsAt: new Date("2030-01-11T19:00:00+01:00"), endsAt: new Date("2030-01-11T23:00:00+01:00") })
        .where(eq(events.id, tier.eventId));

      expect(await confirmOrder(reference)).toMatchObject({ status: "paid" });
    });

    it("accepts a late payment on an order from before the event date was recorded", async () => {
      const tier = await newTier();
      const { reference } = await hold(tier.id);
      await expire(reference);
      await db.update(orders).set({ eventStartsAt: null }).where(eq(orders.paymentReference, reference));

      expect(await confirmOrder(reference)).toMatchObject({ status: "paid" });
    });
  });

  it("gives the last ticket to only one of two late payers", async () => {
    const tier = await newTier({ capacity: 1 });
    const first = await hold(tier.id);
    await expire(first.reference);
    const second = await hold(tier.id, 1, "10.0.0.2");
    await expire(second.reference);

    const results = await Promise.all([
      confirmOrder(first.reference),
      confirmOrder(second.reference),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["paid", "paid_unfulfilled"]);
    expect(await soldFor(tier.id)).toBe(1);
    expect(fakePayments.refunds).toHaveLength(1);
  });

  it("counts a hold as live until just before its expiry", async () => {
    const tier = await newTier({ capacity: 1 });
    const { reference, expiresAt } = await hold(tier.id);

    expect(await confirmOrder(reference, new Date(expiresAt.getTime() - 1))).toMatchObject({
      status: "paid",
    });
  });

  it("cannot oversell to a competing hold made at exactly expiresAt", async () => {
    const tier = await newTier({ capacity: 1 });
    const first = await hold(tier.id);
    const second = await placeHold({
      tierId: tier.id,
      quantity: 1,
      buyerName: "Bola Ade",
      buyerEmail: "bola@example.com",
      ipHash: ipHash("10.0.0.2"),
      now: first.expiresAt,
    });
    if (!second.ok) throw new Error(second.reason);

    expect(await confirmOrder(first.reference, first.expiresAt)).toEqual({
      status: "paid_unfulfilled",
    });
    expect(await confirmOrder(second.reference, first.expiresAt)).toMatchObject({
      status: "paid",
    });
    expect(await soldFor(tier.id)).toBe(1);
    expect(await ticketRows()).toHaveLength(1);
  });

  it("expects the amount stored on the order, not the current tier price", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id, 2);
    await db.update(ticketTiers).set({ priceKobo: 2 * PRICE });
    fakePayments.setVerifyResult(reference, { status: "success", amountKobo: 2 * PRICE });

    expect(await confirmOrder(reference)).toMatchObject({ status: "paid" });
    expect(fakePayments.refunds).toEqual([]);
  });

  it("logs a failed refund instead of throwing", async () => {
    const tier = await newTier({ capacity: 1 });
    const late = await hold(tier.id);
    await expire(late.reference);
    await hold(tier.id, 1, "10.0.0.2");
    vi.spyOn(getPaymentProvider(), "refund").mockRejectedValue(new Error("down"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await confirmOrder(late.reference)).toEqual({ status: "paid_unfulfilled" });
    expect(await orderFor(late.reference)).toMatchObject({
      status: "paid_unfulfilled",
      refundStatus: "failed",
    });
    expect(log).toHaveBeenCalledWith(expect.stringContaining(late.reference), expect.any(Error));
  });

  it("records a refund it asked for, and none where none was due", async () => {
    const tier = await newTier({ capacity: 1 });
    const late = await hold(tier.id);
    await expire(late.reference);
    const winner = await hold(tier.id, 1, "10.0.0.2");

    await confirmOrder(late.reference);
    await confirmOrder(winner.reference);

    expect((await orderFor(late.reference)).refundStatus).toBe("requested");
    expect((await orderFor(winner.reference)).refundStatus).toBeNull();
  });

  it("failed verify → failed, no tickets", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id, 2);
    fakePayments.setVerifyResult(reference, { status: "failed", amountKobo: 2 * PRICE });

    expect(await confirmOrder(reference)).toEqual({ status: "failed" });
    expect((await orderFor(reference)).status).toBe("failed");
    expect(await ticketRows()).toHaveLength(0);
    expect(await soldFor(tier.id)).toBe(0);
    expect(await availableFor(tier.id)).toBe(10);
  });

  it("leaves a pending payment alone", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id);
    fakePayments.setVerifyResult(reference, { status: "pending", amountKobo: PRICE });

    expect(await confirmOrder(reference)).toEqual({ status: "pending" });
    expect((await orderFor(reference)).status).toBe("pending");
    expect(await ticketRows()).toHaveLength(0);
  });

  it.each([PRICE, 2 * PRICE + 1])(
    "fails and refunds once when %i was paid for two",
    async (paid) => {
      const tier = await newTier();
      const { reference } = await hold(tier.id, 2);
      fakePayments.setVerifyResult(reference, { status: "success", amountKobo: paid });
      const refund = vi.spyOn(getPaymentProvider(), "refund");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const results = await Promise.all([confirmOrder(reference), confirmOrder(reference)]);
      results.push(await confirmOrder(reference));

      expect(results).toEqual(Array(3).fill({ status: "failed" }));
      expect(refund).toHaveBeenCalledExactlyOnceWith(reference);
      expect(await orderFor(reference)).toMatchObject({
        status: "failed",
        paidAt: expect.any(Date),
      });
      expect(await ticketRows()).toHaveLength(0);
      expect(await soldFor(tier.id)).toBe(0);
      expect(log).toHaveBeenCalledWith(expect.stringContaining(reference));
    },
  );

  it("never issues tickets for an order it has refunded", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id);
    fakePayments.setVerifyResult(reference, { status: "success", amountKobo: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await confirmOrder(reference);
    fakePayments.setVerifyResult(reference, { status: "success", amountKobo: PRICE });

    expect(await confirmOrder(reference)).toEqual({ status: "failed" });
    expect(await ticketRows()).toHaveLength(0);
  });

  it("refunds a wrong amount paid on an order that had already failed", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id);
    fakePayments.setVerifyResult(reference, { status: "failed", amountKobo: PRICE });
    await confirmOrder(reference);
    fakePayments.setVerifyResult(reference, { status: "success", amountKobo: 1 });
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await confirmOrder(reference)).toEqual({ status: "failed" });
    expect(fakePayments.refunds).toEqual([reference]);
  });

  it("accepts a later success for a failed order while stock is left", async () => {
    const tier = await newTier({ capacity: 2 });
    const { reference } = await hold(tier.id, 2);
    fakePayments.setVerifyResult(reference, { status: "failed", amountKobo: 2 * PRICE });
    expect(await confirmOrder(reference)).toEqual({ status: "failed" });
    fakePayments.setVerifyResult(reference, { status: "success", amountKobo: 2 * PRICE });

    expect(await confirmOrder(reference)).toMatchObject({ status: "paid" });
    expect(await ticketRows()).toHaveLength(2);
    expect(await soldFor(tier.id)).toBe(2);
    expect(fakePayments.refunds).toEqual([]);
  });

  it("re-checks stock when a failed order turns out to be paid", async () => {
    const tier = await newTier({ capacity: 1 });
    const { reference } = await hold(tier.id);
    fakePayments.setVerifyResult(reference, { status: "failed", amountKobo: PRICE });
    await confirmOrder(reference);
    await hold(tier.id, 1, "10.0.0.2");
    fakePayments.setVerifyResult(reference, { status: "success", amountKobo: PRICE });

    // The failed order's hold was released, even though its expiry is still ahead.
    expect(await confirmOrder(reference)).toEqual({ status: "paid_unfulfilled" });
    expect(fakePayments.refunds).toEqual([reference]);
  });

  it("confirms a free order without calling the provider", async () => {
    const tier = await newTier({ priceKobo: 0 });
    const { reference } = await hold(tier.id, 2);
    const verify = vi.spyOn(getPaymentProvider(), "verify");

    expect(await confirmOrder(reference, undefined, { skipVerify: true })).toMatchObject({
      status: "paid",
    });
    expect(verify).not.toHaveBeenCalled();
    expect(await ticketRows()).toHaveLength(2);
  });

  it("refuses to skip verification of an order that costs money", async () => {
    const tier = await newTier();
    const { reference } = await hold(tier.id);

    await expect(confirmOrder(reference, undefined, { skipVerify: true })).rejects.toThrow(
      /skipVerify/,
    );
    expect(await ticketRows()).toHaveLength(0);
  });

  it("is failed for an unknown reference, without calling the provider", async () => {
    const verify = vi.spyOn(getPaymentProvider(), "verify");

    expect(await confirmOrder("ariya-000000000000000000000000")).toEqual({ status: "failed" });
    expect(verify).not.toHaveBeenCalled();
  });
});
