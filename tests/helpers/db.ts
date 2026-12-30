import { randomUUID } from "node:crypto";
import { getTableName, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";

const tables = [
  schema.organizers,
  schema.sandboxes,
  schema.events,
  schema.ticketTiers,
  schema.orders,
  schema.tickets,
  schema.searchLogs,
  schema.rateCounters,
  schema.searchCache,
];

export async function resetDb(): Promise<void> {
  const names = tables.map((table) => sql.identifier(getTableName(table)));
  await db.execute(sql`TRUNCATE ${sql.join(names, sql`, `)} CASCADE`);
}

/** Creates an organizer too, unless `organizerId` is given. */
export async function makeEvent(overrides: Partial<typeof schema.events.$inferInsert> = {}) {
  let { organizerId } = overrides;
  if (!organizerId) {
    const [organizer] = await db
      .insert(schema.organizers)
      .values({ name: "Test Organizer" })
      .returning();
    organizerId = organizer.id;
  }
  const [event] = await db
    .insert(schema.events)
    .values({
      slug: `event-${randomUUID()}`,
      title: "Test Event",
      description: "An evening out.",
      category: "music",
      venue: "Test Hall",
      area: "Yaba",
      startsAt: new Date("2030-01-04T19:00:00+01:00"),
      endsAt: new Date("2030-01-04T23:00:00+01:00"),
      status: "published",
      ...overrides,
      organizerId,
    })
    .returning();
  return event;
}

export async function makeTier(
  eventId: string,
  overrides: Partial<typeof schema.ticketTiers.$inferInsert> = {},
) {
  const [tier] = await db
    .insert(schema.ticketTiers)
    .values({ name: "Regular", priceKobo: 750_000, capacity: 100, ...overrides, eventId })
    .returning();
  return tier;
}
