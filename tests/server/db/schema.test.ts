import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db, withTransaction } from "@/server/db/client";
import {
  events,
  orders,
  organizers,
  sandboxes,
  ticketTiers,
  tickets,
} from "@/server/db/schema";
import { makeEvent, makeTier, resetDb } from "../../helpers/db";

beforeEach(resetDb);

async function sellTicket(eventId: string, tierId: string, key: string) {
  const [order] = await db
    .insert(orders)
    .values({
      tierId,
      eventId,
      quantity: 1,
      amountKobo: 750_000,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: "hash",
      expiresAt: new Date(),
      paymentReference: `ref-${key}`,
    })
    .returning();
  await db.insert(tickets).values({ orderId: order.id, eventId, tierId, viewKey: `key-${key}` });
}

describe("schema", () => {
  it("migrates and enforces sold <= capacity", async () => {
    const event = await makeEvent();
    const tier = await makeTier(event.id, { capacity: 5 });
    const setSold = (sold: number) =>
      db.update(ticketTiers).set({ sold }).where(eq(ticketTiers.id, tier.id));

    await setSold(5);
    await expect(setSold(6)).rejects.toMatchObject({
      cause: { constraint: "ticket_tiers_sold_within_capacity" },
    });
  });

  it("search column ranks title above description", async () => {
    const inDescription = await makeEvent({
      title: "Friday Night Live",
      description: "An evening of afrobeats.",
    });
    const inTitle = await makeEvent({ title: "Afrobeats Night", description: "An evening out." });

    const { rows } = await db.execute<{ id: string }>(sql`
      SELECT id FROM ${events}
      WHERE ${events.search} @@ to_tsquery('english', 'afrobeats')
      ORDER BY ts_rank(${events.search}, to_tsquery('english', 'afrobeats')) DESC
    `);

    expect(rows.map((row) => row.id)).toEqual([inTitle.id, inDescription.id]);
  });

  it("search column covers tags, venue and area", async () => {
    const event = await makeEvent({ tags: ["amapiano"], venue: "Harbour Shed", area: "Ikoyi" });

    const { rows } = await db.execute<{ id: string }>(sql`
      SELECT id FROM ${events}
      WHERE ${events.search} @@ to_tsquery('english', 'amapiano & harbour & ikoyi')
    `);

    expect(rows).toEqual([{ id: event.id }]);
  });

  it("removes everything under an organizer when it is deleted", async () => {
    const event = await makeEvent();
    const tier = await makeTier(event.id);
    await sellTicket(event.id, tier.id, "1");

    await db.delete(organizers).where(eq(organizers.id, event.organizerId));

    for (const table of [events, ticketTiers, orders, tickets]) {
      expect(await db.$count(table)).toBe(0);
    }
  });

  it("removes a sandbox's contents when it is deleted and keeps everything else", async () => {
    const [sandbox] = await db
      .insert(sandboxes)
      .values({ ipHash: "hash", expiresAt: new Date() })
      .returning();
    const [sandboxOrganizer] = await db
      .insert(organizers)
      .values({ name: "Visitor", sandboxId: sandbox.id })
      .returning();
    const publicEvent = await makeEvent();
    const owned = await makeEvent({ organizerId: sandboxOrganizer.id, sandboxId: sandbox.id });
    // A sandbox event under a public organizer must go too.
    const borrowed = await makeEvent({
      organizerId: publicEvent.organizerId,
      sandboxId: sandbox.id,
    });
    for (const [key, event] of [publicEvent, owned, borrowed].entries()) {
      const tier = await makeTier(event.id);
      await sellTicket(event.id, tier.id, String(key));
    }

    await db.delete(sandboxes).where(eq(sandboxes.id, sandbox.id));

    expect(await db.select({ id: organizers.id }).from(organizers)).toEqual([
      { id: publicEvent.organizerId },
    ]);
    expect(await db.select({ id: events.id }).from(events)).toEqual([{ id: publicEvent.id }]);
    for (const table of [ticketTiers, orders, tickets]) {
      expect(await db.select({ eventId: table.eventId }).from(table)).toEqual([
        { eventId: publicEvent.id },
      ]);
    }
  });
});

describe("withTransaction", () => {
  it("returns the callback result and commits", async () => {
    const id = await withTransaction(async (tx) => {
      const [row] = await tx.insert(organizers).values({ name: "Kept" }).returning();
      return row.id;
    });

    expect(await db.$count(organizers, eq(organizers.id, id))).toBe(1);
  });

  it("rolls back when the callback throws", async () => {
    await expect(
      withTransaction(async (tx) => {
        await tx.insert(organizers).values({ name: "Dropped" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(await db.$count(organizers)).toBe(0);
  });
});
