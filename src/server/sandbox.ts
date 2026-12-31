import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";

import { LIMITS, type Category } from "@/lib/constants";
import { env } from "@/lib/env";
import { slugify } from "@/lib/slug";
import { db, withTransaction, type Tx } from "@/server/db/client";
import { events, orders, organizers, sandboxes, ticketTiers } from "@/server/db/schema";
import { LimitError } from "@/server/errors";
import {
  createEvent,
  editableTiers,
  reembedEvent,
  updateEvent,
  type EditRefusal,
  type EventInput,
} from "@/server/events";
import { hit } from "@/server/ratelimit";
import type { Viewer } from "@/server/search/retrieve";
import { issueTicketsForOrders } from "@/server/tickets";

export const SESSION_COOKIE = "ariya_demo";

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;
/** One seed event of each is copied into a new sandbox. */
const COPIED_CATEGORIES: Category[] = ["music", "tech"];
const SOLD_SHARE = 0.6;

type Session = { sandboxId: string; organizerId: string };
/** A signed-in demo visitor, and when their sandbox is deleted. */
export type DemoSession = Session & { expiresAt: Date };
type CookieStore = { get(name: string): { value: string } | undefined };
/** Numbers the made-up buyers across the whole sandbox. */
type Guests = { count: number };

/**
 * The first seed event that starts after the sandbox is gone: copies never roll forward, and
 * one that had started would drop out of its owner's search and stop selling.
 */
async function seedToCopy(tx: Tx, category: Category, expiresAt: Date) {
  const [seed] = await tx
    .select()
    .from(events)
    .where(
      and(
        eq(events.isSeed, true),
        eq(events.status, "published"),
        isNull(events.sandboxId),
        eq(events.category, category),
        gt(events.startsAt, expiresAt),
      ),
    )
    .orderBy(asc(events.startsAt), asc(events.id))
    .limit(1);
  if (!seed) {
    throw new Error(`createSandbox: no ${category} seed event after the sandbox expires; load the seed`);
  }
  return seed;
}

/**
 * Paid orders of one or two tickets for made-up buyers. Copies always start after the sandbox
 * is gone, so nobody has arrived yet: the door count starts at 0, as it would on the night.
 * They were never emailed, and say so.
 */
async function sellTickets(
  tx: Tx,
  tier: typeof ticketTiers.$inferSelect,
  startsAt: Date,
  guests: Guests,
  now: Date,
): Promise<void> {
  const rows: (typeof orders.$inferInsert)[] = [];
  for (let left = tier.sold; left > 0; ) {
    const quantity = Math.min(left, (rows.length % 2) + 1);
    left -= quantity;
    const guest = ++guests.count;
    rows.push({
      tierId: tier.id,
      eventId: tier.eventId,
      quantity,
      amountKobo: tier.priceKobo * quantity,
      buyerName: `Demo Guest ${guest}`,
      buyerEmail: `guest+${guest}@example.com`,
      // Nobody's address: these buyers do not exist.
      ipHash: "demo",
      status: "paid",
      expiresAt: now,
      paidAt: now,
      paymentReference: `ariya-${randomBytes(12).toString("hex")}`,
      emailStatus: "skipped_demo",
      eventStartsAt: startsAt,
    });
  }
  if (!rows.length) return;

  const placed = await tx.insert(orders).values(rows).returning();
  await issueTicketsForOrders(tx, placed);
}

/**
 * Publishes a private copy of a seed event, with sales. The embedding is copied too, so the
 * copy is searchable without a call to the model.
 */
async function copyEvent(
  tx: Tx,
  seed: typeof events.$inferSelect,
  owner: Session,
  guests: Guests,
  now: Date,
): Promise<void> {
  const { title, description, category, tags, venue, area, startsAt, endsAt, cover, embedding } =
    seed;
  const [copy] = await tx
    .insert(events)
    .values({
      ...{ title, description, category, tags, venue, area, startsAt, endsAt, cover, embedding },
      ...owner,
      slug: `${slugify(title)}-${randomBytes(3).toString("hex")}`,
      status: "published",
    })
    .returning({ id: events.id });

  const originals = await tx
    .select()
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, seed.id))
    .orderBy(asc(ticketTiers.priceKobo), asc(ticketTiers.name));
  const tiers = await tx
    .insert(ticketTiers)
    .values(
      originals.map(({ name, priceKobo, capacity }) => ({
        eventId: copy.id,
        name,
        priceKobo,
        capacity,
        sold: Math.round(capacity * SOLD_SHARE),
      })),
    )
    .returning();
  for (const tier of tiers) await sellTickets(tx, tier, startsAt, guests, now);
}

/**
 * A private organizer account with two events already selling, gone after a day.
 * Throws `LimitError` when the address has made too many.
 */
export async function createSandbox(
  ipHash: string,
  now = new Date(),
): Promise<Session & { expiresAt: Date }> {
  const limit = LIMITS.sandboxCreationsPerHourPerIp;
  const { allowed } = await hit(`demo:ip:${ipHash}`, limit, HOUR_SECONDS, now);
  if (!allowed) throw new LimitError("too many demo sandboxes from this address");
  // After the per-IP limit, so one address cannot use up everyone's day.
  const daily = await hit("demo:daily", LIMITS.sandboxCreationsPerDay, DAY_SECONDS, now);
  if (!daily.allowed) throw new LimitError("too many demo sandboxes today", "site");
  const expiresAt = new Date(now.getTime() + LIMITS.sandboxTtlHours * HOUR_SECONDS * 1000);

  return withTransaction(async (tx) => {
    const [{ id: sandboxId }] = await tx
      .insert(sandboxes)
      .values({ ipHash, expiresAt })
      .returning({ id: sandboxes.id });
    const [{ id: organizerId }] = await tx
      .insert(organizers)
      .values({ name: "Demo Organizer", isDemo: true, sandboxId })
      .returning({ id: organizers.id });

    const guests: Guests = { count: 0 };
    for (const category of COPIED_CATEGORIES) {
      const seed = await seedToCopy(tx, category, expiresAt);
      await copyEvent(tx, seed, { sandboxId, organizerId }, guests, now);
    }
    return { sandboxId, organizerId, expiresAt };
  });
}

const signature = (payload: string) =>
  createHmac("sha256", env.SESSION_SECRET).update(payload).digest("base64url");

const sessionSchema = z.object({ s: z.guid(), o: z.guid(), e: z.number() });

/** The cookie's value: who the visitor is and until when, signed so it cannot be edited. */
export function signSession(sandboxId: string, organizerId: string, expiresAt: Date): string {
  const session = { s: sandboxId, o: organizerId, e: expiresAt.getTime() };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

/** The session in a genuine, unexpired cookie value, otherwise null. */
export function readSession(cookieValue?: string, now = new Date()): DemoSession | null {
  const parts = cookieValue?.split(".");
  if (parts?.length !== 2) return null;
  const [payload, given] = parts;
  const expected = Buffer.from(signature(payload));
  const actual = Buffer.from(given);
  // timingSafeEqual throws on unequal lengths.
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return null;
  }
  const session = sessionSchema.safeParse(json);
  if (!session.success || session.data.e <= now.getTime()) return null;
  return { sandboxId: session.data.s, organizerId: session.data.o, expiresAt: new Date(session.data.e) };
}

/** The demo visitor behind the request's cookie, for organizer pages and routes. */
export function getSession(cookies: CookieStore): DemoSession | null {
  return readSession(cookies.get(SESSION_COOKIE)?.value);
}

/** What the visitor may see: their own sandbox's events on top of the public ones. */
export function getViewer(cookies: CookieStore): Viewer {
  return { sandboxId: getSession(cookies)?.sandboxId ?? null };
}

/** Counts one event creation, and throws `LimitError` past the day's allowance. */
export async function assertCanCreateEvent(sandboxId: string, now = new Date()): Promise<void> {
  const limit = LIMITS.eventCreationsPerSandboxPerDay;
  const { allowed } = await hit(`sandbox:events:${sandboxId}`, limit, DAY_SECONDS, now);
  if (!allowed) throw new LimitError("too many events created today");
}

/**
 * The only way a sandbox visitor creates an event: `createEvent` alone would make it public.
 */
export async function createSandboxEvent(
  viewer: Viewer,
  input: EventInput,
  now = new Date(),
): Promise<{ id: string; slug: string }> {
  const { sandboxId } = viewer;
  const [organizer] = z.guid().safeParse(sandboxId).success
    ? await db
        .select({ id: organizers.id })
        .from(organizers)
        .where(and(eq(organizers.sandboxId, sandboxId!), eq(organizers.isDemo, true)))
    : [];
  if (!sandboxId || !organizer) throw new Error("createSandboxEvent: the viewer has no sandbox");
  await assertCanCreateEvent(sandboxId, now);
  return createEvent(organizer.id, input, { sandboxId });
}

/** The visitor's own event, ready for the edit form, with what limits each tier; else null. */
export async function sandboxEventForEdit(session: Pick<DemoSession, "sandboxId" | "organizerId">, eventId: string) {
  if (!z.guid().safeParse(eventId).success) return null;
  const [event] = await db
    .select({
      id: events.id,
      title: events.title,
      category: events.category,
      description: events.description,
      tags: events.tags,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      venue: events.venue,
      area: events.area,
    })
    .from(events)
    .where(
      and(
        eq(events.id, eventId),
        eq(events.organizerId, session.organizerId),
        eq(events.sandboxId, session.sandboxId),
      ),
    );
  if (!event) return null;
  return { ...event, tiers: await editableTiers(event.id) };
}

/**
 * Saves an edit to the visitor's own event. A change to what search reads embeds the event again,
 * which counts against the sandbox's daily event allowance and the site's model budget, like a
 * new event; a change to tickets or times alone costs nothing.
 */
export async function updateSandboxEvent(
  session: Pick<DemoSession, "sandboxId" | "organizerId">,
  eventId: string,
  input: z.output<typeof EventInput>,
  now = new Date(),
): Promise<{ ok: true } | EditRefusal | null> {
  if (!(await sandboxEventForEdit(session, eventId))) return null;
  // Counted only once the edit is allowed, and before it is written: over the allowance, nothing saves.
  const outcome = await updateEvent(eventId, input, async (textChanged) => {
    if (textChanged) await assertCanCreateEvent(session.sandboxId, now);
  });
  if (!outcome.ok) return outcome;
  if (outcome.textChanged) await reembedEvent(eventId);
  return { ok: true };
}
