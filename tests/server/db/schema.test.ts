import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { db, withTransaction } from "@/server/db/client";
import { events, orders, organizers, ticketTiers, tickets } from "@/server/db/schema";
import { makeEvent, makeTier, resetDb } from "../../helpers/db";

beforeEach(resetDb);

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
    const [order] = await db
      .insert(orders)
      .values({
        tierId: tier.id,
        eventId: event.id,
        quantity: 1,
        buyerName: "Ada",
        buyerEmail: "ada@example.com",
        ipHash: "hash",
        expiresAt: new Date(),
        paymentReference: "ref-1",
      })
      .returning();
    await db
      .insert(tickets)
      .values({ orderId: order.id, eventId: event.id, tierId: tier.id, viewKey: "key-1" });

    await db.delete(organizers).where(eq(organizers.id, event.organizerId));

    for (const table of [events, ticketTiers, orders, tickets]) {
      expect(await db.$count(table)).toBe(0);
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
