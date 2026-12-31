import { createHmac } from "node:crypto";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIMITS } from "@/lib/constants";
import { db } from "@/server/db/client";
import { events, orders, organizers, sandboxes, ticketTiers, tickets } from "@/server/db/schema";
import { LimitError } from "@/server/errors";
import { fakeLLM, fakeProvider } from "@/server/llm/fake";
import { runDaily } from "@/server/maintenance";
import { hit } from "@/server/ratelimit";
import {
  assertCanCreateEvent,
  createSandbox,
  createSandboxEvent,
  getSession,
  getViewer,
  readSession,
  SESSION_COOKIE,
  signSession,
} from "@/server/sandbox";
import { visibleEventsWhere } from "@/server/search/retrieve";
import { loadSeed } from "../../scripts/seed";
import { makeEvent, makeTier, resetDb } from "../helpers/db";

const HOUR_MS = 60 * 60 * 1000;
const NOW = new Date("2030-01-02T12:00:00Z");
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR_MS);
const EMBEDDING = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));

async function seedEvent(title: string, category: string, hours: number) {
  const event = await makeEvent({
    title,
    category,
    startsAt: at(hours),
    endsAt: at(hours + 3),
    isSeed: true,
    tags: ["live"],
    cover: "/covers/a.jpg",
    embedding: EMBEDDING,
  });
  await makeTier(event.id, { name: "Regular", capacity: 45, sold: 7, baselineSold: 7 });
  await makeTier(event.id, { name: "VIP", priceKobo: 2_000_000, capacity: 8 });
  return event;
}

/** One music and one tech event to copy, plus ones that must not be picked. */
async function seedCatalogue() {
  await seedEvent("Past Jazz", "music", -24);
  const music = await seedEvent("Jazz Night", "music", 30);
  await seedEvent("Later Jazz", "music", 48);
  const tech = await seedEvent("Build Meetup", "tech", 72);
  await seedEvent("Comedy Hour", "comedy", 2);
  return { music, tech };
}

const copiesIn = (sandboxId: string) =>
  db.select().from(events).where(eq(events.sandboxId, sandboxId)).orderBy(asc(events.startsAt));

const tiersOf = (eventId: string) =>
  db
    .select()
    .from(ticketTiers)
    .where(eq(ticketTiers.eventId, eventId))
    .orderBy(asc(ticketTiers.priceKobo));

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
});
afterEach(() => vi.restoreAllMocks());

describe("createSandbox", () => {
  it("sandbox starts with two published copies with sales and check-ins", async () => {
    const { music, tech } = await seedCatalogue();
    const embed = vi.spyOn(fakeProvider, "embed");

    const { sandboxId, organizerId, expiresAt } = await createSandbox("ip-a", NOW);

    expect(embed).not.toHaveBeenCalled();
    expect(fakeLLM.calls).toBe(0);
    expect(expiresAt).toEqual(at(LIMITS.sandboxTtlHours));
    expect(await db.select().from(sandboxes)).toMatchObject([
      { id: sandboxId, ipHash: "ip-a", expiresAt: at(24) },
    ]);
    const [organizer] = await db.select().from(organizers).where(eq(organizers.id, organizerId));
    expect(organizer).toMatchObject({ isDemo: true, sandboxId });

    const copies = await copiesIn(sandboxId);
    expect(copies).toHaveLength(2);
    for (const [copy, original] of [
      [copies[0], music],
      [copies[1], tech],
    ]) {
      expect(copy).toMatchObject({
        organizerId,
        title: original.title,
        description: original.description,
        category: original.category,
        tags: original.tags,
        venue: original.venue,
        area: original.area,
        cover: original.cover,
        startsAt: original.startsAt,
        endsAt: original.endsAt,
        status: "published",
        isSeed: false,
        embedding: original.embedding,
      });
      expect(copy.slug).toMatch(/^(jazz-night|build-meetup)-[0-9a-f]{6}$/);

      const tiers = await tiersOf(copy.id);
      expect(tiers).toMatchObject([
        { name: "Regular", priceKobo: 750_000, capacity: 45, sold: 27, baselineSold: 0 },
        { name: "VIP", priceKobo: 2_000_000, capacity: 8, sold: 5, baselineSold: 0 },
      ]);
      for (const tier of tiers) {
        const paid = await db.select().from(orders).where(eq(orders.tierId, tier.id));
        expect(paid.reduce((sum, order) => sum + order.quantity, 0)).toBe(tier.sold);
        for (const order of paid) {
          expect(order.status).toBe("paid");
          expect(order.eventId).toBe(copy.id);
          expect([1, 2]).toContain(order.quantity);
          expect(order.amountKobo).toBe(tier.priceKobo * order.quantity);
          expect(order.paidAt).toEqual(NOW);
          // Never emailed, and the order page says so rather than "still on its way".
          expect(order.emailStatus).toBe("skipped_demo");
          expect(order.paymentReference).toMatch(/^ariya-[0-9a-f]{24}$/);
          const issued = await db.select().from(tickets).where(eq(tickets.orderId, order.id));
          expect(issued).toHaveLength(order.quantity);
        }
        const issued = await db.select().from(tickets).where(eq(tickets.tierId, tier.id));
        expect(issued).toHaveLength(tier.sold);
        // The event is still to come, so nobody has been let in yet.
        expect(issued.filter((ticket) => ticket.checkedInAt)).toEqual([]);
      }
    }

    const buyers = await db.select().from(orders);
    const numbers = buyers.map((order) => {
      const [, n] = /^Demo Guest (\d+)$/.exec(order.buyerName)!;
      expect(order.buyerEmail).toBe(`guest+${n}@example.com`);
      return Number(n);
    });
    expect(numbers.sort((a, b) => a - b)).toEqual(buyers.map((_, i) => i + 1));
  });

  it("copies the first seeds that start after the sandbox expires", async () => {
    for (const category of ["music", "tech"]) {
      for (const hours of [2, 20, 30]) await seedEvent(`${category} in ${hours}`, category, hours);
    }

    const { sandboxId, expiresAt } = await createSandbox("ip-a", NOW);

    const copies = await copiesIn(sandboxId);
    expect(copies.map((copy) => copy.title).sort()).toEqual(["music in 30", "tech in 30"]);
    const lastMoment = new Date(expiresAt.getTime() - 1);
    const visible = await db
      .select({ id: events.id })
      .from(events)
      .where(and(visibleEventsWhere({ sandboxId }, lastMoment), eq(events.sandboxId, sandboxId)));
    expect(visible.map(({ id }) => id).sort()).toEqual(copies.map(({ id }) => id).sort());
  });

  it("sandbox copies don't modify the seed originals", async () => {
    await seedCatalogue();
    const snapshot = async () => ({
      events: await db.select().from(events).where(eq(events.isSeed, true)).orderBy(events.id),
      tiers: await db
        .select({ tier: ticketTiers })
        .from(ticketTiers)
        .innerJoin(events, eq(events.id, ticketTiers.eventId))
        .where(eq(events.isSeed, true))
        .orderBy(ticketTiers.id),
      orders: await db
        .select({ id: orders.id })
        .from(orders)
        .innerJoin(events, eq(events.id, orders.eventId))
        .where(eq(events.isSeed, true)),
    });
    const before = await snapshot();

    await createSandbox("ip-a", NOW);

    const after = await snapshot();
    expect(after).toEqual(before);
    expect(after.orders).toEqual([]);
  });

  it("copies from the real seed catalogue", async () => {
    await loadSeed(NOW);

    const { sandboxId } = await createSandbox("ip-a", NOW);

    const copies = await copiesIn(sandboxId);
    expect(copies.map((copy) => copy.category).sort()).toEqual(["music", "tech"]);
    expect(copies.every((copy) => copy.embedding)).toBe(true);
  });

  it("never copies another sandbox's events", async () => {
    await seedCatalogue();
    const first = await createSandbox("ip-a", NOW);
    const second = await createSandbox("ip-b", NOW);

    expect(await copiesIn(first.sandboxId)).toHaveLength(2);
    expect(await copiesIn(second.sandboxId)).toHaveLength(2);
    expect(await db.select().from(events).where(isNull(events.sandboxId))).toHaveLength(5);
  });

  it.each(["music", "tech"])("leaves nothing behind when no %s seed is upcoming", async (missing) => {
    await seedEvent("Only", missing === "music" ? "tech" : "music", 30);
    // Upcoming, but it would start while the sandbox is still alive.
    await seedEvent("Too Soon", missing, LIMITS.sandboxTtlHours);

    await expect(createSandbox("ip-a", NOW)).rejects.toThrow(`no ${missing} seed event after the sandbox expires`);

    expect(await db.select().from(sandboxes)).toEqual([]);
    expect(await db.select().from(organizers).where(isNotNull(organizers.sandboxId))).toEqual([]);
    expect(await db.select().from(orders)).toEqual([]);
  });

  it("refuses a fourth sandbox from one address within the hour", async () => {
    await seedCatalogue();
    for (let i = 0; i < 3; i++) await createSandbox("ip-a", NOW);

    await expect(createSandbox("ip-a", NOW)).rejects.toThrow(LimitError);

    expect(await db.select().from(sandboxes)).toHaveLength(3);
    await expect(createSandbox("ip-b", NOW)).resolves.toBeDefined();
    await expect(createSandbox("ip-a", at(1))).resolves.toBeDefined();
  });

  it("refuses any sandbox once the site has made 100 today", async () => {
    await seedCatalogue();
    for (let i = 0; i < LIMITS.sandboxCreationsPerDay; i++) {
      await hit("demo:daily", LIMITS.sandboxCreationsPerDay, 86_400, NOW);
    }

    await expect(createSandbox("ip-z", NOW)).rejects.toThrow("too many demo sandboxes today");
    expect(await db.select().from(sandboxes)).toEqual([]);
  });

  it("is removed with everything in it by the daily job once expired", async () => {
    await seedCatalogue();
    const { sandboxId } = await createSandbox("ip-a", NOW);

    await runDaily(at(25));

    expect(await copiesIn(sandboxId)).toEqual([]);
    expect(await db.select().from(orders)).toEqual([]);
    expect(await db.select().from(tickets)).toEqual([]);
    expect(await db.select().from(organizers).where(isNotNull(organizers.sandboxId))).toEqual([]);
  });
});

describe("session", () => {
  const sandboxId = "11111111-1111-4111-8111-111111111111";
  const organizerId = "22222222-2222-4222-8222-222222222222";
  const sign = (expiresAt = at(24)) => signSession(sandboxId, organizerId, expiresAt);
  const hmac = (payload: string, secret = "test-session-secret") =>
    createHmac("sha256", secret).update(payload).digest("base64url");

  it("reads back what was signed", () => {
    const [payload, signature] = sign().split(".");

    expect(signature).toBe(hmac(payload));
    expect(readSession(sign(), NOW)).toEqual({ sandboxId, organizerId, expiresAt: at(24) });
  });

  it("tampered or expired session cookie reads as null", () => {
    const [payload, signature] = sign().split(".");
    const forged = Buffer.from(
      JSON.stringify({ s: organizerId, o: organizerId, e: at(48).getTime() }),
    ).toString("base64url");
    const junk = Buffer.from("not json").toString("base64url");
    const wrongShape = Buffer.from(JSON.stringify({ s: sandboxId })).toString("base64url");

    for (const value of [
      undefined,
      "",
      "nodot",
      `${payload}.`,
      `${payload}.${signature}.x`,
      `${forged}.${signature}`,
      `${payload}.${signature.slice(1)}`,
      `${payload}.${signature}A`,
      `${payload}.${hmac(payload, "another-secret")}`,
      `${junk}.${hmac(junk)}`,
      `${wrongShape}.${hmac(wrongShape)}`,
    ]) {
      expect(readSession(value, NOW), String(value)).toBeNull();
    }
    expect(readSession(sign(NOW), NOW)).toBeNull();
    expect(readSession(sign(at(-1)), NOW)).toBeNull();
  });

  it("gives the viewer the cookie's sandbox, or none", () => {
    const jar = (value?: string) => ({
      get: (name: string) => (name === SESSION_COOKIE && value ? { value } : undefined),
    });

    expect(SESSION_COOKIE).toBe("ariya_demo");
    expect(getViewer(jar(sign(new Date(Date.now() + HOUR_MS))))).toEqual({ sandboxId });
    expect(getViewer(jar("tampered.cookie"))).toEqual({ sandboxId: null });
    expect(getViewer(jar())).toEqual({ sandboxId: null });
  });

  it("gives the organizer pages the whole session, or null", () => {
    const expiresAt = new Date(Date.now() + HOUR_MS);
    const jar = (value?: string) => ({
      get: (name: string) => (name === SESSION_COOKIE && value ? { value } : undefined),
    });

    expect(getSession(jar(sign(expiresAt)))).toEqual({ sandboxId, organizerId, expiresAt });
    expect(getSession(jar("tampered.cookie"))).toBeNull();
    expect(getSession(jar())).toBeNull();
  });
});

describe("event creation", () => {
  const input = () => ({
    title: "Visitor Event",
    description: "Something a recruiter typed into the form.",
    area: "Yaba" as const,
    category: "music" as const,
    venue: "Test Hall",
    tags: [],
    startsAt: new Date(Date.now() + 48 * HOUR_MS),
    endsAt: new Date(Date.now() + 50 * HOUR_MS),
    tiers: [{ name: "Regular", priceKobo: 0, capacity: 10 }],
  });

  it("11th event creation in a day is refused", async () => {
    await seedCatalogue();
    const { sandboxId } = await createSandbox("ip-a", NOW);

    // One fixed instant, so the run cannot straddle UTC midnight and land in two windows.
    const today = new Date();
    // The two copies made with the sandbox do not count.
    for (let i = 0; i < LIMITS.eventCreationsPerSandboxPerDay; i++) {
      await createSandboxEvent({ sandboxId }, input(), today);
    }

    await expect(createSandboxEvent({ sandboxId }, input(), today)).rejects.toThrow(LimitError);
    await expect(assertCanCreateEvent(sandboxId, today)).rejects.toThrow(LimitError);
    // The allowance is per day: the next UTC day starts afresh.
    await expect(assertCanCreateEvent(sandboxId, new Date(today.getTime() + 86_400_000))).resolves.toBeUndefined();
    expect(await copiesIn(sandboxId)).toHaveLength(12);
  });

  it("puts a visitor's event in their sandbox under the demo organizer", async () => {
    await seedCatalogue();
    const { sandboxId, organizerId } = await createSandbox("ip-a", NOW);

    const { id } = await createSandboxEvent({ sandboxId }, input());

    const [event] = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.sandboxId, sandboxId)));
    expect(event).toMatchObject({ organizerId, status: "draft" });
  });

  it.each([null, "not-a-uuid", "33333333-3333-4333-8333-333333333333"])(
    "creates nothing for a viewer whose sandbox is %s",
    async (sandboxId) => {
      await expect(createSandboxEvent({ sandboxId }, input())).rejects.toThrow("no sandbox");

      expect(await db.select().from(events)).toEqual([]);
    },
  );
});
