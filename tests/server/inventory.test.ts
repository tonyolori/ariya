import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { LIMITS } from "@/lib/constants";
import { ipHash } from "@/lib/hash";
import { db, withTransaction } from "@/server/db/client";
import { orders, ticketTiers } from "@/server/db/schema";
import { availableFor, placeHold } from "@/server/inventory";

import { makeEvent, makeTier, resetDb } from "../helpers/db";

const MINUTE_MS = 60_000;
const IP_A = ipHash("10.0.0.1");
const IP_B = ipHash("10.0.0.2");

function hold(tierId: string, overrides: Partial<Parameters<typeof placeHold>[0]> = {}) {
  return placeHold({
    tierId,
    quantity: 1,
    buyerName: "Ada Obi",
    buyerEmail: "ada@example.com",
    ipHash: IP_A,
    ...overrides,
  });
}

async function newTier(capacity = 10) {
  const event = await makeEvent();
  return makeTier(event.id, { capacity });
}

function outcomes(results: Awaited<ReturnType<typeof placeHold>>[]) {
  return results.map((result) => (result.ok ? "ok" : result.reason));
}

beforeEach(resetDb);

describe("availableFor", () => {
  it("holds reduce availability, expired holds do not", async () => {
    const tier = await newTier(10);
    await hold(tier.id, { quantity: 3 });
    expect(await availableFor(tier.id)).toBe(7);

    await db.update(orders).set({ expiresAt: new Date(Date.now() - MINUTE_MS) });
    expect(await availableFor(tier.id)).toBe(10);
  });

  it("subtracts sold tickets but not orders that are no longer pending", async () => {
    const tier = await newTier(10);
    await hold(tier.id, { quantity: 3 });
    await db.update(orders).set({ status: "failed" });
    await db.update(ticketTiers).set({ sold: 4 }).where(eq(ticketTiers.id, tier.id));

    expect(await availableFor(tier.id)).toBe(6);
  });

  it("sees uncommitted holds of the transaction it is given", async () => {
    const tier = await newTier(10);
    await withTransaction(async (tx) => {
      await tx.insert(orders).values({
        tierId: tier.id,
        eventId: tier.eventId,
        quantity: 2,
        buyerName: "Ada Obi",
        buyerEmail: "ada@example.com",
        ipHash: "ip-a",
        expiresAt: new Date(Date.now() + MINUTE_MS),
        paymentReference: "ariya-0123456789abcdef01234567",
        amountKobo: 1_500_000,
      });
      expect(await availableFor(tier.id, tx)).toBe(8);
    });
  });

  it("is 0 for a tier that does not exist", async () => {
    expect(await availableFor("00000000-0000-4000-8000-000000000000")).toBe(0);
    expect(await availableFor("not-a-uuid")).toBe(0);
  });
});

describe("placeHold", () => {
  it("records a pending order that expires after the hold TTL", async () => {
    const tier = await newTier();
    const now = new Date("2029-06-01T12:00:00Z");
    const result = await hold(tier.id, {
      quantity: 2,
      buyerName: "  Ada Obi  ",
      buyerEmail: " ada@example.com ",
      now,
    });

    if (!result.ok) throw new Error(result.reason);
    // Paystack allows only alphanumerics, "-", "." and "=" in a reference.
    expect(result.reference).toMatch(/^ariya-[0-9a-f]{24}$/);
    expect(result.expiresAt).toEqual(new Date(now.getTime() + LIMITS.holdTtlMinutes * MINUTE_MS));

    const [order] = await db.select().from(orders).where(eq(orders.id, result.orderId));
    expect(order).toMatchObject({
      tierId: tier.id,
      eventId: tier.eventId,
      quantity: 2,
      buyerName: "Ada Obi",
      buyerEmail: "ada@example.com",
      ipHash: IP_A,
      status: "pending",
      expiresAt: result.expiresAt,
      paymentReference: result.reference,
    });
  });

  it("stores and returns the price of the tickets at the time of the hold", async () => {
    const event = await makeEvent();
    const tier = await makeTier(event.id, { priceKobo: 250_000 });
    const result = await hold(tier.id, { quantity: 3 });
    await db.update(ticketTiers).set({ priceKobo: 999 });

    expect(result).toMatchObject({ ok: true, amountKobo: 750_000 });
    const [order] = await db.select().from(orders);
    expect(order.amountKobo).toBe(750_000);
  });

  it("trims a long buyer name to the limit without splitting a character", async () => {
    const tier = await newTier();
    await hold(tier.id, { buyerName: "🎉".repeat(LIMITS.buyerNameMaxLength + 5) });

    const [order] = await db.select().from(orders);
    expect(order.buyerName).toBe("🎉".repeat(LIMITS.buyerNameMaxLength));
  });

  it("releases a hold once `now` reaches its expiry", async () => {
    const tier = await newTier(1);
    const now = new Date("2029-06-01T12:00:00Z");
    const first = await hold(tier.id, { now });
    if (!first.ok) throw new Error(first.reason);

    const justBefore = new Date(first.expiresAt.getTime() - 1);
    expect(await hold(tier.id, { now: justBefore })).toEqual({ ok: false, reason: "sold_out" });
    expect(await hold(tier.id, { now: first.expiresAt })).toMatchObject({ ok: true });
  });

  it("tells a sold-out tier apart from one with too few left", async () => {
    const tier = await newTier(3);
    await hold(tier.id, { quantity: 2 });
    expect(await hold(tier.id, { quantity: 2 })).toEqual({ ok: false, reason: "not_enough" });
    await hold(tier.id, { quantity: 1 });
    expect(await hold(tier.id)).toEqual({ ok: false, reason: "sold_out" });
    expect(await db.select().from(orders)).toHaveLength(2);
  });

  it.each([1, 2, 3, 4, 5])("no oversell under concurrency (run %i)", async () => {
    const tier = await newTier(5);
    const results = await Promise.all(
      Array.from({ length: 50 }, (_, i) => hold(tier.id, { ipHash: ipHash(`ip-${i}`) })),
    );

    expect(outcomes(results).filter((outcome) => outcome === "ok")).toHaveLength(5);
    expect(
      outcomes(results).filter((outcome) => outcome === "sold_out" || outcome === "not_enough"),
    ).toHaveLength(45);
    expect(await availableFor(tier.id)).toBe(0);
    const [{ held }] = await db
      .select({ held: sql`sum(${orders.quantity})`.mapWith(Number) })
      .from(orders);
    expect(held).toBe(5);
  });

  it("per-IP hold cap: concurrent holds past the cap are refused", async () => {
    const tier = await newTier(100);
    const results = await Promise.all(
      Array.from({ length: LIMITS.maxActiveHoldsPerIp + 1 }, () => hold(tier.id)),
    );

    expect(outcomes(results).sort()).toEqual([
      ...Array<string>(LIMITS.maxActiveHoldsPerIp).fill("ok"),
      "too_many_holds",
    ]);
  });

  it("per-IP hold cap holds across tiers bought at the same time", async () => {
    const tiers = await Promise.all(Array.from({ length: 20 }, () => newTier()));
    const results = await Promise.all(tiers.map((tier) => hold(tier.id)));

    expect(outcomes(results).filter((outcome) => outcome === "ok")).toHaveLength(
      LIMITS.maxActiveHoldsPerIp,
    );
    expect(outcomes(results).filter((outcome) => outcome === "too_many_holds")).toHaveLength(
      tiers.length - LIMITS.maxActiveHoldsPerIp,
    );
  });

  it("does not count expired or settled orders against the per-IP cap", async () => {
    const tier = await newTier(100);
    for (let i = 0; i < LIMITS.maxActiveHoldsPerIp; i++) await hold(tier.id);
    expect(await hold(tier.id)).toEqual({ ok: false, reason: "too_many_holds" });
    expect(await hold(tier.id, { ipHash: IP_B })).toMatchObject({ ok: true });

    await db.update(orders).set({ status: "paid" });
    expect(await hold(tier.id)).toMatchObject({ ok: true });

    await db.update(orders).set({ status: "pending", expiresAt: new Date(0) });
    expect(await hold(tier.id)).toMatchObject({ ok: true });
  });

  it.each([0, -1, 1.5, Number.NaN, LIMITS.maxTicketsPerOrder + 1])(
    "rejects quantity %s",
    async (quantity) => {
      const tier = await newTier(100);
      expect(await hold(tier.id, { quantity })).toEqual({ ok: false, reason: "invalid_quantity" });
    },
  );

  it("accepts the largest allowed quantity", async () => {
    const tier = await newTier(100);
    const result = await hold(tier.id, { quantity: LIMITS.maxTicketsPerOrder });
    expect(result).toMatchObject({ ok: true });
  });

  it.each([
    ["an empty name", { buyerName: "   " }],
    ["a name with a null byte", { buyerName: "Ada\u0000" }],
    ["an invalid email", { buyerEmail: "ada@" }],
  ])("rejects %s", async (_label, overrides) => {
    const tier = await newTier();
    expect(await hold(tier.id, overrides)).toEqual({ ok: false, reason: "invalid_buyer" });
  });

  it.each([
    ["a draft event", { status: "draft" as const }],
    ["a past event", { startsAt: new Date("2020-01-01T19:00:00Z") }],
  ])("rejects %s", async (_label, overrides) => {
    const event = await makeEvent(overrides);
    const tier = await makeTier(event.id);
    expect(await hold(tier.id)).toEqual({ ok: false, reason: "event_unavailable" });
  });

  it("rejects an event from the moment it starts", async () => {
    const event = await makeEvent();
    const tier = await makeTier(event.id);
    expect(await hold(tier.id, { now: event.startsAt })).toEqual({
      ok: false,
      reason: "event_unavailable",
    });
  });

  it.each(["", "ip-a", "a".repeat(LIMITS.ipHashLength + 1), undefined])(
    "throws on the malformed ipHash %j",
    async (bad) => {
      const tier = await newTier();
      await expect(hold(tier.id, { ipHash: bad as string })).rejects.toThrow(/ipHash/);
      expect(await db.select().from(orders)).toHaveLength(0);
    },
  );

  it.each(["00000000-0000-4000-8000-000000000000", "not-a-uuid"])(
    "rejects the unknown tier %s",
    async (tierId) => {
      expect(await hold(tierId)).toEqual({ ok: false, reason: "event_unavailable" });
    },
  );

  describe("daily ticket limits per address", () => {
    const paidOut = (orderId: string) =>
      db.update(orders).set({ status: "paid" }).where(eq(orders.id, orderId));

    it("allows 10 free tickets a day, then refuses, while paid tickets still sell", async () => {
      const free = await makeTier((await makeEvent()).id, { priceKobo: 0, capacity: 100 });
      const paid = await newTier(100);
      for (const quantity of [6, 4]) {
        const result = await hold(free.id, { quantity });
        if (!result.ok) throw new Error(result.reason);
        await paidOut(result.orderId);
      }

      expect(await hold(free.id)).toEqual({ ok: false, reason: "daily_limit" });
      expect((await hold(free.id, { ipHash: IP_B })).ok).toBe(true);
      expect((await hold(paid.id)).ok).toBe(true);
    });

    it("counts free tickets from the last 24 hours only", async () => {
      const free = await makeTier((await makeEvent()).id, { priceKobo: 0, capacity: 100 });
      const start = new Date();
      const first = await hold(free.id, { quantity: 10, now: start });
      if (!first.ok) throw new Error(first.reason);
      await paidOut(first.orderId);

      const nextDay = new Date(start.getTime() + 24 * 60 * MINUTE_MS + 1);
      expect(await hold(free.id, { now: new Date(start.getTime() + MINUTE_MS) })).toMatchObject({
        reason: "daily_limit",
      });
      expect((await hold(free.id, { now: nextDay })).ok).toBe(true);
    });

    it("ignores failed and expired orders", async () => {
      const free = await makeTier((await makeEvent()).id, { priceKobo: 0, capacity: 100 });
      const result = await hold(free.id, { quantity: 10 });
      if (!result.ok) throw new Error(result.reason);
      await db.update(orders).set({ status: "failed" }).where(eq(orders.id, result.orderId));

      expect((await hold(free.id, { quantity: 10 })).ok).toBe(true);
    });

    it("refuses a paid order that would take the address past 20 tickets a day", async () => {
      const tier = await newTier(100);
      for (const quantity of [10, 9]) {
        const result = await hold(tier.id, { quantity });
        if (!result.ok) throw new Error(result.reason);
        await paidOut(result.orderId);
      }

      // Live holds count too: they are tickets on their way to being bought.
      expect((await hold(tier.id)).ok).toBe(true);
      expect(await hold(tier.id)).toEqual({ ok: false, reason: "daily_limit" });
    });
  });
});
