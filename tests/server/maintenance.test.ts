import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { GET } from "@/app/api/cron/daily/route";
import { db } from "@/server/db/client";
import {
  events,
  orders,
  organizers,
  rateCounters,
  sandboxes,
  searchCache,
  searchLogs,
  ticketTiers,
  tickets,
} from "@/server/db/schema";
import { runDaily } from "@/server/maintenance";
import { makeEvent, makeTier, resetDb } from "../helpers/db";

const NOW = new Date("2030-01-10T05:00:00+01:00"); // a Thursday
const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

async function makeOrder(
  tier: { id: string; eventId: string },
  overrides: Partial<typeof orders.$inferInsert> = {},
) {
  const [order] = await db
    .insert(orders)
    .values({
      tierId: tier.id,
      eventId: tier.eventId,
      quantity: 2,
      amountKobo: 1_500_000,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: "a".repeat(32),
      expiresAt: ahead(DAY_MS),
      paymentReference: `ariya-${randomUUID()}`,
      createdAt: ago(60_000),
      ...overrides,
    })
    .returning();
  await db.insert(tickets).values({
    orderId: order.id,
    eventId: tier.eventId,
    tierId: tier.id,
    viewKey: randomUUID(),
  });
  return order;
}

const eventById = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0];

beforeEach(resetDb);

describe("runDaily", () => {
  it("rolls past seed events forward by whole weeks keeping weekday and time", async () => {
    const past = await makeEvent({
      isSeed: true,
      startsAt: new Date("2029-12-29T22:30:00+01:00"), // a Saturday, over a week ago
      endsAt: new Date("2029-12-30T04:00:00+01:00"),
    });
    const visitors = await makeEvent({
      startsAt: new Date("2029-12-29T22:30:00+01:00"),
      endsAt: new Date("2029-12-30T04:00:00+01:00"),
    });

    expect((await runDaily(NOW)).rolled).toBe(1);

    expect(await eventById(past.id)).toMatchObject({
      startsAt: new Date("2030-01-12T22:30:00+01:00"),
      endsAt: new Date("2030-01-13T04:00:00+01:00"),
    });
    expect((await eventById(visitors.id)).startsAt).toEqual(visitors.startsAt);
  });

  const seedAt = (start: string, end: string) =>
    makeEvent({ isSeed: true, startsAt: new Date(start), endsAt: new Date(end) });

  it("leaves seed events that start later today or before 05:00 tomorrow", async () => {
    const tonight = await seedAt("2030-01-10T22:00:00+01:00", "2030-01-11T03:00:00+01:00");
    const early = await seedAt("2030-01-11T04:00:00+01:00", "2030-01-11T06:00:00+01:00");

    expect((await runDaily(NOW)).rolled).toBe(0);

    expect((await eventById(tonight.id)).startsAt).toEqual(tonight.startsAt);
    expect((await eventById(early.id)).startsAt).toEqual(early.startsAt);
  });

  it.each([
    [
      "started at 20:00 yesterday",
      ["2030-01-09T20:00:00+01:00", "2030-01-09T23:00:00+01:00"],
      ["2030-01-16T20:00:00+01:00", "2030-01-16T23:00:00+01:00"],
    ],
    [
      "starts exactly now",
      ["2030-01-10T05:00:00+01:00", "2030-01-10T07:00:00+01:00"],
      ["2030-01-17T05:00:00+01:00", "2030-01-17T07:00:00+01:00"],
    ],
    [
      "started exactly two weeks ago",
      ["2029-12-27T05:00:00+01:00", "2029-12-27T07:00:00+01:00"],
      ["2030-01-17T05:00:00+01:00", "2030-01-17T07:00:00+01:00"],
    ],
    [
      "started a week ago, later in the day",
      ["2030-01-03T22:00:00+01:00", "2030-01-04T02:00:00+01:00"],
      ["2030-01-10T22:00:00+01:00", "2030-01-11T02:00:00+01:00"],
    ],
  ])("rolls a seed event that %s to its next slot, once", async (_name, from, to) => {
    const event = await seedAt(from[0], from[1]);

    expect((await runDaily(NOW)).rolled).toBe(1);

    expect(await eventById(event.id)).toMatchObject({
      startsAt: new Date(to[0]),
      endsAt: new Date(to[1]),
    });
    expect((await runDaily(NOW)).rolled).toBe(0);
  });

  it("restores baseline sold after 24h", async () => {
    const seed = await makeEvent({ isSeed: true });
    const tier = await makeTier(seed.id, { baselineSold: 10, sold: 16 });
    const old = ago(DAY_MS + 60_000);
    await makeOrder(tier, { status: "paid", createdAt: old });
    await makeOrder(tier, { status: "failed", createdAt: old });
    await makeOrder(tier, { status: "pending", createdAt: old });
    const recent = await makeOrder(tier, { status: "paid", quantity: 3 });
    const other = await makeEvent();
    const otherTier = await makeTier(other.id, { sold: 2 });
    const kept = await makeOrder(otherTier, { status: "paid", createdAt: old });

    expect((await runDaily(NOW)).reset).toBe(3);

    const rows = await db.select().from(ticketTiers);
    expect(rows.find((row) => row.id === tier.id)?.sold).toBe(13);
    expect(rows.find((row) => row.id === otherTier.id)?.sold).toBe(2);
    const left = [recent.id, kept.id].sort();
    expect((await db.select().from(orders)).map((o) => o.id).sort()).toEqual(left);
    expect((await db.select().from(tickets)).map((t) => t.orderId).sort()).toEqual(left);
  });

  it("never restores more than the capacity", async () => {
    const seed = await makeEvent({ isSeed: true });
    const tier = await makeTier(seed.id, { capacity: 10, baselineSold: 9, sold: 10 });
    await makeOrder(tier, { status: "paid" });

    await runDaily(NOW);

    expect((await db.select().from(ticketTiers))[0].sold).toBe(10);
  });

  it("deletes expired sandbox and its events, orders, tickets", async () => {
    const [expired, live] = await db
      .insert(sandboxes)
      .values([
        { ipHash: "x", expiresAt: ago(1000) },
        { ipHash: "y", expiresAt: ahead(1000) },
      ])
      .returning();
    for (const sandbox of [expired, live]) {
      const [organizer] = await db
        .insert(organizers)
        .values({ name: "Visitor", sandboxId: sandbox.id })
        .returning();
      const event = await makeEvent({ organizerId: organizer.id, sandboxId: sandbox.id });
      await makeOrder(await makeTier(event.id), { status: "paid" });
    }

    expect((await runDaily(NOW)).sandboxesDeleted).toBe(1);

    expect((await db.select().from(sandboxes)).map((s) => s.id)).toEqual([live.id]);
    for (const table of [organizers, events, ticketTiers, orders, tickets]) {
      expect(await db.select().from(table)).toHaveLength(1);
    }
  });

  it("marks only expired pending orders as expired", async () => {
    const tier = await makeTier((await makeEvent()).id);
    const stale = await makeOrder(tier, { expiresAt: ago(1000) });
    const active = await makeOrder(tier);
    const paid = await makeOrder(tier, { status: "paid", expiresAt: ago(1000) });

    expect((await runDaily(NOW)).holdsExpired).toBe(1);

    const status = new Map((await db.select().from(orders)).map((o) => [o.id, o.status]));
    expect([stale, active, paid].map((o) => status.get(o.id))).toEqual([
      "expired",
      "pending",
      "paid",
    ]);
  });

  it("purges old search logs, expired cache and old rate counters", async () => {
    const log = { query: "jazz", path: "smart" as const, latencyMs: 1, ipHash: "x" };
    await db.insert(searchLogs).values([
      { ...log, query: "old", createdAt: ago(31 * DAY_MS) },
      { ...log, query: "new", createdAt: ago(29 * DAY_MS) },
    ]);
    await db.insert(searchCache).values([
      { key: "old", value: 1, expiresAt: ago(1000) },
      { key: "new", value: 1, expiresAt: ahead(1000) },
    ]);
    await db.insert(rateCounters).values([
      { key: "old", windowStart: ago(3 * DAY_MS), count: 1 },
      { key: "new", windowStart: ago(DAY_MS), count: 1 },
    ]);

    await runDaily(NOW);

    expect((await db.select().from(searchLogs)).map((r) => r.query)).toEqual(["new"]);
    expect((await db.select().from(searchCache)).map((r) => r.key)).toEqual(["new"]);
    expect((await db.select().from(rateCounters)).map((r) => r.key)).toEqual(["new"]);
  });
});

describe("cron route", () => {
  const call = (authorization?: string) =>
    GET(
      new Request("http://localhost/api/cron/daily", {
        headers: authorization === undefined ? {} : { authorization },
      }),
    );

  it.each([
    undefined,
    "",
    "test-cron-secret",
    "Bearer wrong-secret!!!",
    "Bearer test-cron-secret-and-more",
  ])("cron route rejects missing secret (%j)", async (authorization) => {
    expect((await call(authorization)).status).toBe(401);
  });

  it("runs the maintenance and returns its summary", async () => {
    const response = await call("Bearer test-cron-secret");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      rolled: 0,
      reset: 0,
      sandboxesDeleted: 0,
      holdsExpired: 0,
    });
  });
});
