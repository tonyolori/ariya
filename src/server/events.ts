import { randomBytes } from "node:crypto";
import { and, asc, eq, exists, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { AREAS, CATEGORIES, LIMITS } from "@/lib/constants";
import { slugify } from "@/lib/slug";
import { db, withTransaction } from "@/server/db/client";
import { events, orders, ticketTiers } from "@/server/db/schema";
import { spendModelCall } from "@/server/llm/budget";
import { getLLM, LLMError, withTimeout } from "@/server/llm/provider";

/** Postgres rejects null bytes in text. */
export const text = (min: number, max: number) =>
  z
    .string()
    .refine((value) => !value.includes("\u0000"), "must not contain null bytes")
    .trim()
    .min(min)
    .max(max);

/** The fields a visitor's event and a seed event have in common. */
export const eventFields = {
  title: text(3, 100),
  description: text(20, 2000),
  area: z.enum(AREAS),
  category: z.enum(CATEGORIES),
  venue: text(1, 100),
  tags: z.array(text(1, 30)).max(8),
};

export const EventInput = z
  .object({
    ...eventFields,
    startsAt: z.date().refine((date) => date > new Date(), "must be in the future"),
    endsAt: z.date(),
    tiers: z
      .array(
        z.object({
          /** An existing tier, when editing. */
          id: z.guid().optional(),
          name: text(1, 50),
          // Ten tickets at the top price still fit in the int4 order amount.
          priceKobo: z.int().min(0).max(10_000_000),
          capacity: z.int().min(1).max(5000),
        }),
      )
      .min(1)
      .max(5),
  })
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, {
    path: ["endsAt"],
    message: "must be after startsAt",
  });

export type EventInput = z.input<typeof EventInput>;

/** What an event is embedded as, so search can find it by meaning. */
export function embeddingText(event: {
  title: string;
  description: string;
  tags: string[];
  venue: string;
  area: string;
}): string {
  const { title, description, tags, venue, area } = event;
  return [title, description, tags.join(", "), venue, area].join("\n");
}

/** Creates a draft. Pass `sandboxId` for a visitor's event, or it is public once published. */
export async function createEvent(
  organizerId: string,
  input: EventInput,
  opts: { sandboxId?: string } = {},
): Promise<{ id: string; slug: string }> {
  const { tiers, ...fields } = EventInput.parse(input);
  const slug = `${slugify(fields.title)}-${randomBytes(3).toString("hex")}`;

  return withTransaction(async (tx) => {
    const [event] = await tx
      .insert(events)
      .values({ ...fields, slug, organizerId, sandboxId: opts.sandboxId })
      .returning({ id: events.id, slug: events.slug });
    await tx.insert(ticketTiers).values(
      tiers.map(({ name, priceKobo, capacity }) => ({ name, priceKobo, capacity, eventId: event.id })),
    );
    return event;
  });
}

/** Publishing never waits on the model: without an embedding, keyword search still finds it. */
export async function publishEvent(eventId: string): Promise<void> {
  const [event] = z.guid().safeParse(eventId).success
    ? await db.select().from(events).where(eq(events.id, eventId))
    : [];
  if (!event) throw new Error(`publishEvent: event not found: ${eventId}`);

  const embedding = await embedEvent(event);
  await db.update(events).set({ status: "published", embedding }).where(eq(events.id, eventId));
}

/**
 * The event's embedding, or null when the model cannot be used or the site's daily allowance
 * of model calls is spent: keyword search still finds it.
 */
export async function embedEvent(event: Parameters<typeof embeddingText>[0] & { id: string }) {
  if (!(await spendModelCall())) {
    console.error(`Event ${event.id} has no embedding: the daily model allowance is spent`);
    return null;
  }
  try {
    // A visitor is waiting, so this gets their timeout rather than the offline one.
    const [vector] = await withTimeout(
      getLLM().embed([embeddingText(event)], "document"),
      LIMITS.llmTimeoutMs,
    );
    if (!vector?.length) throw new LLMError("invalid_output");
    return vector;
  } catch (error) {
    if (!(error instanceof LLMError)) throw error;
    console.error(`Event ${event.id} has no embedding: ${error.kind}`, error);
    return null;
  }
}

/** Why an edit was refused, by field path, in words for the form. */
export type EditRefusal = { ok: false; fields: string[]; messages: Record<string, string> };

/** An existing tier, as an edit may change it. */
export type EditableTier = { id: string; name: string; priceKobo: number; capacity: number; sold: number; hasOrders: boolean };

/** Whether any order, of any status, names the tier: such a tier keeps its price and stays. */
const hasOrders = (q: Pick<typeof db, "select">) =>
  exists(q.select({ one: sql`1` }).from(orders).where(eq(orders.tierId, ticketTiers.id))).mapWith(Boolean);

/** The event's tiers with what limits an edit: paid tickets, and whether any order names it. */
export async function editableTiers(eventId: string): Promise<EditableTier[]> {
  return db
    .select({
      id: ticketTiers.id,
      name: ticketTiers.name,
      priceKobo: ticketTiers.priceKobo,
      capacity: ticketTiers.capacity,
      sold: ticketTiers.sold,
      hasOrders: hasOrders(db),
    })
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventId))
    .orderBy(asc(ticketTiers.priceKobo), asc(ticketTiers.name), asc(ticketTiers.id));
}

/**
 * Applies an edit to an event, all or nothing. A tier with orders keeps its price and can't be
 * removed, and its capacity may rise but never drop (its name may change); no tier goes below
 * what it has sold.
 * Returns the refusal, by field, instead of throwing, so the form can say what to change.
 * The caller has checked the event is the visitor's own.
 */
export async function updateEvent(
  eventId: string,
  input: z.output<typeof EventInput>,
  /** Runs once the edit is known to be allowed, before anything is written; may throw. */
  beforeWrite: (textChanged: boolean) => Promise<void> = async () => {},
): Promise<{ ok: true; textChanged: boolean } | EditRefusal> {
  return withTransaction(async (tx) => {
    // One edit at a time per event. NO KEY UPDATE, not UPDATE: a hold holding its tier lock
    // still takes a key-share lock on this row to write its order, and UPDATE would block it
    // while we wait for that tier: a deadlock.
    const [current] = await tx.select().from(events).where(eq(events.id, eventId)).for("no key update");
    if (!current) throw new Error(`updateEvent: event not found: ${eventId}`);
    // Lock the tiers first, alone, so no hold or sale lands between the checks and the write.
    await tx.select({ id: ticketTiers.id }).from(ticketTiers).where(eq(ticketTiers.eventId, eventId)).for("update");
    // Then read what the guards depend on in a separate statement: under read committed it sees
    // every hold committed by whoever held the locks before us. In the locking statement itself,
    // an EXISTS over orders would still use the snapshot from before it waited.
    const existing = await tx
      .select({
        id: ticketTiers.id,
        priceKobo: ticketTiers.priceKobo,
        capacity: ticketTiers.capacity,
        sold: ticketTiers.sold,
        hasOrders: hasOrders(tx),
      })
      .from(ticketTiers)
      .where(eq(ticketTiers.eventId, eventId));
    const byId = new Map(existing.map((tier) => [tier.id, tier]));

    const messages: Record<string, string> = {};
    input.tiers.forEach((tier, index) => {
      if (!tier.id) return;
      const before = byId.get(tier.id);
      if (!before) {
        messages[`tiers.${index}.name`] = "This ticket isn't part of the event any more. Remove it and add it again.";
        return;
      }
      if (before.hasOrders && tier.priceKobo !== before.priceKobo) {
        messages[`tiers.${index}.priceKobo`] = "This ticket has orders, so its price stays as it was.";
      }
      // Orders, live holds included, were taken against this capacity: settling one must still
      // fit, so it may rise but never drop. Without orders, it still can't go below what's sold.
      if (before.hasOrders && tier.capacity < before.capacity) {
        messages[`tiers.${index}.capacity`] = `This ticket has orders, so keep at least ${before.capacity}. You can raise it.`;
      } else if (tier.capacity < before.sold) {
        messages[`tiers.${index}.capacity`] = `${before.sold} of these are sold, so keep at least ${before.sold}.`;
      }
    });
    const kept = new Set(input.tiers.map((tier) => tier.id).filter(Boolean));
    const removed = existing.filter((tier) => !kept.has(tier.id));
    if (removed.some((tier) => tier.hasOrders)) {
      messages.tiers = "A ticket that has orders can't be removed. Put it back to save the rest.";
    }
    if (Object.keys(messages).length) return { ok: false, fields: Object.keys(messages), messages };

    const { tiers, ...fields } = input;
    const textChanged = embeddingText(current) !== embeddingText(fields);
    await beforeWrite(textChanged);
    await tx.update(events).set(fields).where(eq(events.id, eventId));
    for (const tier of tiers) {
      if (!tier.id) continue;
      await tx
        .update(ticketTiers)
        .set({ name: tier.name, priceKobo: tier.priceKobo, capacity: tier.capacity })
        .where(and(eq(ticketTiers.id, tier.id), eq(ticketTiers.eventId, eventId)));
    }
    const added = tiers.filter((tier) => !tier.id);
    if (added.length) {
      await tx.insert(ticketTiers).values(
        added.map(({ name, priceKobo, capacity }) => ({ name, priceKobo, capacity, eventId })),
      );
    }
    if (removed.length) {
      await tx.delete(ticketTiers).where(
        and(
          eq(ticketTiers.eventId, eventId),
          inArray(
            ticketTiers.id,
            removed.map((tier) => tier.id),
          ),
        ),
      );
    }
    return { ok: true, textChanged };
  });
}

/** After an edit that changed what search reads: embed again, or clear it for keyword search. */
export async function reembedEvent(eventId: string): Promise<void> {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return;
  await db.update(events).set({ embedding: await embedEvent(event) }).where(eq(events.id, eventId));
}
