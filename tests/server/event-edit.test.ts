import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { LIMITS } from "@/lib/constants";
import { ipHash } from "@/lib/hash";
import { db, withTransaction } from "@/server/db/client";
import { events, orders, ticketTiers } from "@/server/db/schema";
import { LimitError } from "@/server/errors";
import { EventInput, updateEvent } from "@/server/events";
import { placeHold } from "@/server/inventory";
import { fakeLLM } from "@/server/llm/fake";
import { assertCanCreateEvent, sandboxEventForEdit, updateSandboxEvent } from "@/server/sandbox";

import { makeEvent, makeTier, resetDb } from "../helpers/db";
import { makeSandbox } from "../helpers/sandbox";

const NOW = new Date("2030-01-01T12:00:00Z");

async function setUp() {
  const session = await makeSandbox();
  const event = await makeEvent({
    title: "Rooftop Night",
    description: "Live music on a Lekki rooftop at sundown.",
    sandboxId: session.sandboxId,
    organizerId: session.organizerId,
  });
  const sold = await makeTier(event.id, { name: "Regular", priceKobo: 500_000, capacity: 50, sold: 10 });
  const spare = await makeTier(event.id, { name: "VIP", priceKobo: 2_000_000, capacity: 10 });
  await db.insert(orders).values({
    eventId: event.id,
    tierId: sold.id,
    quantity: 10,
    amountKobo: 5_000_000,
    buyerName: "Ada",
    buyerEmail: "ada@example.com",
    ipHash: "x",
    paymentReference: `ref-${event.id}`,
    status: "paid",
    expiresAt: NOW,
  });
  return { session, event, sold, spare };
}

/** The edit as the form sends it, from the event as it stands. */
function input(event: Awaited<ReturnType<typeof makeEvent>>, tiers: EventInput["tiers"], changes: Partial<EventInput> = {}) {
  return EventInput.parse({
    title: event.title,
    description: event.description,
    area: event.area,
    category: event.category,
    venue: event.venue,
    tags: event.tags,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    tiers,
    ...changes,
  });
}

const tier = (row: typeof ticketTiers.$inferSelect, changes: Partial<EventInput["tiers"][number]> = {}) => ({
  id: row.id,
  name: row.name,
  priceKobo: row.priceKobo,
  capacity: row.capacity,
  ...changes,
});

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
});

describe("editing an event", () => {
  it("reads the visitor's own event with what limits each tier", async () => {
    const { session, event, sold, spare } = await setUp();

    const found = await sandboxEventForEdit(session, event.id);

    expect(found?.tiers.map((row) => [row.id, row.sold, row.hasOrders])).toEqual([
      [sold.id, 10, true],
      [spare.id, 0, false],
    ]);
    expect(await sandboxEventForEdit(await makeSandbox(), event.id)).toBeNull();
  });

  it("saves a new title and embeds the event again, counted against the allowance", async () => {
    const { session, event, sold, spare } = await setUp();

    const outcome = await updateSandboxEvent(
      session,
      event.id,
      input(event, [tier(sold), tier(spare)], { title: "Rooftop Night, Again" }),
      NOW,
    );

    expect(outcome).toEqual({ ok: true });
    const [saved] = await db.select().from(events).where(eq(events.id, event.id));
    expect(saved.title).toBe("Rooftop Night, Again");
    expect(saved.embedding).not.toBeNull();
    for (let i = 1; i < LIMITS.eventCreationsPerSandboxPerDay; i++) await assertCanCreateEvent(session.sandboxId, NOW);
    await expect(assertCanCreateEvent(session.sandboxId, NOW)).rejects.toThrow(LimitError);
  });

  it("renames a sold tier and raises its capacity, adds one and drops an unsold one", async () => {
    const { session, event, sold, spare } = await setUp();

    const outcome = await updateSandboxEvent(
      session,
      event.id,
      input(event, [tier(sold, { name: "General", capacity: 80 }), { name: "Student", priceKobo: 200_000, capacity: 20 }]),
      NOW,
    );

    expect(outcome).toEqual({ ok: true });
    const rows = await db.select().from(ticketTiers).where(eq(ticketTiers.eventId, event.id));
    expect(rows.map((row) => [row.name, row.capacity, row.sold]).sort()).toEqual([
      ["General", 80, 10],
      ["Student", 20, 0],
    ]);
    expect(rows.some((row) => row.id === spare.id)).toBe(false);
  });

  it("refuses, field by field, a sold tier's new price, capacity under what's sold, or its removal", async () => {
    const { session, event, sold, spare } = await setUp();

    const priced = await updateSandboxEvent(
      session,
      event.id,
      input(event, [tier(sold, { priceKobo: 600_000, capacity: 9 }), tier(spare)]),
      NOW,
    );
    expect(priced).toMatchObject({ ok: false, fields: ["tiers.0.priceKobo", "tiers.0.capacity"] });
    expect(priced && !priced.ok && priced.messages["tiers.0.capacity"]).toBe(
      "This ticket has orders, so keep at least 50. You can raise it.",
    );

    const removed = await updateSandboxEvent(session, event.id, input(event, [tier(spare)]), NOW);
    expect(removed).toMatchObject({ ok: false, fields: ["tiers"] });

    // Nothing was written by either.
    const [row] = await db.select().from(ticketTiers).where(eq(ticketTiers.id, sold.id));
    expect([row.priceKobo, row.capacity]).toEqual([500_000, 50]);
  });

  it("never lowers a tier with orders, a live hold included, so a held seat can still settle", async () => {
    const { session, event, sold, spare } = await setUp();
    const hold = await placeHold({
      tierId: spare.id,
      quantity: 3,
      buyerName: "Bola",
      buyerEmail: "bola@example.com",
      ipHash: ipHash("10.0.0.9"),
      now: NOW,
    });
    expect(hold.ok).toBe(true);

    // Above what's sold, but below what the tier already promised.
    const lowered = await updateSandboxEvent(
      session,
      event.id,
      input(event, [tier(sold, { capacity: 20 }), tier(spare, { capacity: 3 })]),
      NOW,
    );
    expect(lowered).toMatchObject({ ok: false, fields: ["tiers.0.capacity", "tiers.1.capacity"] });
    expect(lowered && !lowered.ok && lowered.messages["tiers.1.capacity"]).toBe(
      "This ticket has orders, so keep at least 10. You can raise it.",
    );
    const [kept] = await db.select().from(ticketTiers).where(eq(ticketTiers.id, spare.id));
    expect(kept.capacity).toBe(10);

    expect(
      await updateSandboxEvent(session, event.id, input(event, [tier(sold, { capacity: 50 }), tier(spare, { capacity: 12 })]), NOW),
    ).toEqual({ ok: true });
  });

  it("refuses a text change once the day's allowance is spent, but saves ticket changes for free", async () => {
    const { session, event, sold, spare } = await setUp();
    for (let i = 0; i < LIMITS.eventCreationsPerSandboxPerDay; i++) await assertCanCreateEvent(session.sandboxId, NOW);

    await expect(
      updateSandboxEvent(session, event.id, input(event, [tier(sold), tier(spare)], { title: "New Name" }), NOW),
    ).rejects.toThrow(LimitError);
    const [unchanged] = await db.select().from(events).where(eq(events.id, event.id));
    expect(unchanged.title).toBe("Rooftop Night");

    expect(
      await updateSandboxEvent(session, event.id, input(event, [tier(sold), tier(spare, { capacity: 30 })]), NOW),
    ).toEqual({ ok: true });
  });

  it("doesn't deadlock with a hold that has its tier locked and is writing its order", async () => {
    const { event, sold, spare } = await setUp();
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    // The hold's order: tier row first (as placeHold), then the order row, whose foreign key
    // takes a share lock on the event row the edit already holds.
    const hold = withTransaction(async (tx) => {
      await tx.select().from(ticketTiers).where(eq(ticketTiers.id, spare.id)).for("update");
      await sleep(150);
      await tx.insert(orders).values({
        eventId: event.id,
        tierId: spare.id,
        quantity: 1,
        amountKobo: spare.priceKobo,
        buyerName: "Kemi",
        buyerEmail: "kemi@example.com",
        ipHash: "y",
        paymentReference: `ref-hold-${event.id}`,
        status: "pending",
        expiresAt: new Date(NOW.getTime() + 600_000),
      });
    });
    await sleep(50);
    const edit = updateEvent(event.id, input(event, [tier(sold), tier(spare, { capacity: 15 })]));

    const [held, edited] = await Promise.allSettled([hold, edit]);
    expect(held.status).toBe("fulfilled");
    expect(edited).toMatchObject({ status: "fulfilled" });
  });

  it("sees a hold that commits while the edit waits on its tier, and refuses the cut", async () => {
    const { event, sold, spare } = await setUp();
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    // The hold has written its order but not committed when the edit asks for the tier.
    let edit: Promise<Awaited<ReturnType<typeof updateEvent>>> | undefined;
    await withTransaction(async (tx) => {
      await tx.select().from(ticketTiers).where(eq(ticketTiers.id, spare.id)).for("update");
      await tx.insert(orders).values({
        eventId: event.id,
        tierId: spare.id,
        quantity: 3,
        amountKobo: spare.priceKobo * 3,
        buyerName: "Tunde",
        buyerEmail: "tunde@example.com",
        ipHash: "z",
        paymentReference: `ref-race-${event.id}`,
        status: "pending",
        expiresAt: new Date(NOW.getTime() + 600_000),
      });
      edit = updateEvent(event.id, input(event, [tier(sold), tier(spare, { capacity: 2 })]));
      await sleep(150);
    });

    expect(await edit).toMatchObject({ ok: false, fields: ["tiers.1.capacity"] });
    const [kept] = await db.select().from(ticketTiers).where(eq(ticketTiers.id, spare.id));
    expect(kept.capacity).toBe(10);
  });

  it("is not found for another sandbox's event", async () => {
    const { event, sold, spare } = await setUp();

    expect(await updateSandboxEvent(await makeSandbox(), event.id, input(event, [tier(sold), tier(spare)]), NOW)).toBeNull();
  });
});
