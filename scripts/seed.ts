// Loads seed/events.json. Safe to run again: events are matched by slug. Run: npm run db:seed
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";

import { slugify } from "@/lib/slug";
import { db, withTransaction, type Tx } from "@/server/db/client";
import { events, orders, organizers, ticketTiers } from "@/server/db/schema";
import { embeddingText } from "@/server/events";
import { getLLM } from "@/server/llm/provider";
import { restoreSeedSold } from "@/server/maintenance";
import { SeedFile, type SeedEvent } from "@/server/seed-schema";

const SEED_FILE = new URL("../seed/events.json", import.meta.url);
const HOUR_MS = 60 * 60 * 1000;

const lagosDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" });
const WEDNESDAY = 3; // 0 = Sunday

/**
 * The first Lagos date, from about three days before `dayOffset` on, that falls on the
 * event's authored weekday (see SeedEvent.dayOffset). On a Wednesday it is `dayOffset` days
 * ahead; on other days it is within 1 to 6 days of the earliest date considered.
 */
export function schedule({ dayOffset, startTime, durationHours }: SeedEvent, now: Date) {
  const today = lagosDate.format(now);
  const earliest = Math.max(1, dayOffset - 3);
  const weekday = (new Date(today).getUTCDay() + earliest) % 7;
  const days = earliest + ((WEDNESDAY + dayOffset - weekday + 7) % 7);
  // Lagos is UTC+1 all year, so whole days can be added as hours.
  const startsAt = new Date(
    new Date(`${today}T${startTime}:00+01:00`).getTime() + days * 24 * HOUR_MS,
  );
  return { startsAt, endsAt: new Date(startsAt.getTime() + durationHours * HOUR_MS) };
}

/** The id of each public organizer named, creating the ones that do not exist yet. */
async function organizerIds(tx: Tx, names: string[]): Promise<Map<string, string>> {
  const columns = { id: organizers.id, name: organizers.name };
  const found = await tx
    .select(columns)
    .from(organizers)
    .where(
      and(
        inArray(organizers.name, names),
        isNull(organizers.sandboxId),
        eq(organizers.isDemo, false),
      ),
    );
  const ids = new Map(found.map(({ name, id }) => [name, id]));
  const missing = names.filter((name) => !ids.has(name));
  if (missing.length) {
    const created = await tx
      .insert(organizers)
      .values(missing.map((name) => ({ name })))
      .returning(columns);
    for (const { name, id } of created) ids.set(name, id);
  }
  return ids;
}

/** Tiers are matched by name, so their orders survive a reload. */
async function loadTiers(tx: Tx, eventId: string, tiers: SeedEvent["tiers"]): Promise<void> {
  const existing = await tx
    .select({ id: ticketTiers.id, name: ticketTiers.name })
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventId))
    .for("update");
  const ids = new Map(existing.map(({ name, id }) => [name, id]));

  await tx.delete(ticketTiers).where(
    and(
      eq(ticketTiers.eventId, eventId),
      notInArray(
        ticketTiers.name,
        tiers.map((tier) => tier.name),
      ),
    ),
  );
  for (const tier of tiers) {
    const values = { ...tier, eventId, sold: tier.baselineSold };
    const id = ids.get(tier.name);
    if (id) await tx.update(ticketTiers).set(values).where(eq(ticketTiers.id, id));
    else await tx.insert(ticketTiers).values(values);
  }
}

/**
 * Seed events no longer in the file, as when a title (and so its slug) is corrected. One with
 * live visitor orders is unpublished rather than deleted, so nobody's ticket disappears; a
 * later load deletes it once the daily job has cleared those orders.
 */
async function retireStaleEvents(tx: Tx, slugs: string[]): Promise<void> {
  const stale = and(eq(events.isSeed, true), isNull(events.sandboxId), notInArray(events.slug, slugs));
  const liveOrders = tx
    .select({ eventId: orders.eventId })
    .from(orders)
    .where(inArray(orders.status, ["pending", "paid", "paid_unfulfilled"]));
  await tx.delete(events).where(and(stale, notInArray(events.id, liveOrders)));
  await tx.update(events).set({ status: "draft" }).where(stale);
}

/** Publishes the seed catalogue, dated from the Lagos date of `now`. */
export async function loadSeed(now = new Date()): Promise<{ loaded: number }> {
  const seed = SeedFile.parse(JSON.parse(readFileSync(SEED_FILE, "utf8")));
  // Before the transaction: a failed or slow model call must not leave half a catalogue.
  const embeddings = await getLLM().embed(seed.map(embeddingText), "document");

  await withTransaction(async (tx) => {
    const ids = await organizerIds(tx, [...new Set(seed.map((event) => event.organizer))]);
    for (const [index, event] of seed.entries()) {
      const { title, description, category, tags, venue, area, cover } = event;
      const values = {
        ...{ title, description, category, tags, venue, area, cover },
        ...schedule(event, now),
        organizerId: ids.get(event.organizer)!,
        embedding: embeddings[index],
        status: "published" as const,
        isSeed: true,
      };
      const slug = slugify(title);
      const [row] = await tx
        .insert(events)
        .values({ ...values, slug })
        .onConflictDoUpdate({ target: events.slug, set: values, setWhere: eq(events.isSeed, true) })
        .returning({ id: events.id });
      if (!row) throw new Error(`loadSeed: the slug "${slug}" belongs to an event that is not seed`);
      await loadTiers(tx, row.id, event.tiers);
    }
    await retireStaleEvents(tx, seed.map((event) => slugify(event.title)));
    await restoreSeedSold(tx);
  }, { isolationLevel: "read committed" });

  return { loaded: seed.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { loaded } = await loadSeed();
    console.log(`Seeded ${loaded} events.`);
  } finally {
    await db.$client.end();
  }
}
