import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { AREAS, CATEGORIES, LIMITS } from "@/lib/constants";
import { slugify } from "@/lib/slug";
import { db, withTransaction } from "@/server/db/client";
import { events, ticketTiers } from "@/server/db/schema";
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
    await tx.insert(ticketTiers).values(tiers.map((tier) => ({ ...tier, eventId: event.id })));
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
