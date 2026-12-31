import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import { slugify } from "@/lib/slug";
import { db } from "@/server/db/client";
import { events, organizers, rateCounters, sandboxes, ticketTiers } from "@/server/db/schema";
import { createEvent, EventInput, publishEvent } from "@/server/events";
import { spendModelCall } from "@/server/llm/budget";
import { fakeLLM, fakeProvider } from "@/server/llm/fake";
import { resetDb } from "../helpers/db";

const HOUR_MS = 60 * 60 * 1000;
const soon = (hours: number) => new Date(Date.now() + hours * HOUR_MS);

const input = (overrides: Partial<EventInput> = {}): EventInput => ({
  title: "Mama's Jazz Night!",
  description: "A quartet plays standards in the courtyard.",
  area: "Yaba",
  category: "music",
  venue: "Test Hall",
  tags: ["jazz", "live band"],
  startsAt: soon(48),
  endsAt: soon(52),
  tiers: [{ name: "Regular", priceKobo: 500_000, capacity: 80 }],
  ...overrides,
});

let organizerId: string;

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
  [{ id: organizerId }] = await db.insert(organizers).values({ name: "Org" }).returning();
});
afterEach(() => vi.restoreAllMocks());

const stored = async (id: string) =>
  (await db.select().from(events).where(eq(events.id, id)))[0];

describe("slugify", () => {
  it.each([
    ["Mama's Jazz Night!", "mamas-jazz-night"],
    ["  Alté:  New—Voices  ", "alte-new-voices"],
    ["!!!", "event"],
  ])("turns %j into %s", (title, slug) => expect(slugify(title)).toBe(slug));
});

describe("createEvent", () => {
  it("creates a draft with its tiers and a suffixed slug", async () => {
    const created = await createEvent(organizerId, input());

    expect(created.slug).toMatch(/^mamas-jazz-night-[0-9a-f]{6}$/);
    expect(await stored(created.id)).toMatchObject({
      organizerId,
      slug: created.slug,
      status: "draft",
      isSeed: false,
      sandboxId: null,
      tags: ["jazz", "live band"],
    });
    const tiers = await db.select().from(ticketTiers);
    expect(tiers).toMatchObject([
      { eventId: created.id, name: "Regular", priceKobo: 500_000, capacity: 80, sold: 0 },
    ]);
  });

  it("puts the event in the given sandbox", async () => {
    const [sandbox] = await db
      .insert(sandboxes)
      .values({ ipHash: "x", expiresAt: soon(24) })
      .returning();

    const { id } = await createEvent(organizerId, input(), { sandboxId: sandbox.id });

    expect((await stored(id)).sandboxId).toBe(sandbox.id);
  });

  it("rejects past startsAt and unknown area", async () => {
    await expect(createEvent(organizerId, input({ startsAt: soon(-1) }))).rejects.toThrow(
      /startsAt/,
    );
    await expect(createEvent(organizerId, input({ area: "Mars" as never }))).rejects.toThrow(
      /area/,
    );
    expect(await db.select().from(events)).toEqual([]);
  });

  const tier = { name: "Regular", priceKobo: 0, capacity: 1 };
  it.each<[string, Partial<EventInput>]>([
    ["a 2-letter title", { title: "ab" }],
    ["a 101-letter title", { title: "a".repeat(101) }],
    ["a short description", { description: "too short" }],
    ["a long description", { description: "a".repeat(2001) }],
    ["an unknown category", { category: "politics" as never }],
    ["9 tags", { tags: Array.from({ length: 9 }, (_, i) => `t${i}`) }],
    ["an end at the start", { startsAt: new Date("2030-01-01"), endsAt: new Date("2030-01-01") }],
    ["no tiers", { tiers: [] }],
    ["6 tiers", { tiers: Array.from({ length: 6 }, () => tier) }],
    ["a price over the limit", { tiers: [{ ...tier, priceKobo: 10_000_001 }] }],
    ["a negative price", { tiers: [{ ...tier, priceKobo: -1 }] }],
    ["no capacity", { tiers: [{ ...tier, capacity: 0 }] }],
    ["a capacity over 5000", { tiers: [{ ...tier, capacity: 5001 }] }],
    ["a null byte", { venue: "Hall\u0000" }],
  ])("rejects %s", (_name, change) => {
    expect(EventInput.safeParse(input(change)).success).toBe(false);
  });

  it("accepts the limits themselves", () => {
    const limits = input({
      title: "abc",
      tiers: Array.from({ length: 5 }, () => ({ ...tier, priceKobo: 10_000_000, capacity: 5000 })),
    });
    expect(EventInput.safeParse(limits).success).toBe(true);
  });
});

describe("publishEvent", () => {
  it("publishes with a document embedding of the event's text", async () => {
    const { id } = await createEvent(organizerId, input());
    const embed = vi.spyOn(fakeProvider, "embed");

    await publishEvent(id);

    const event = await stored(id);
    expect(event.status).toBe("published");
    expect(event.embedding).toHaveLength(768);
    const [texts, purpose] = embed.mock.calls[0];
    expect(purpose).toBe("document");
    for (const part of ["Mama's Jazz Night!", "quartet", "live band", "Test Hall", "Yaba"]) {
      expect(texts[0]).toContain(part);
    }
  });

  it("still publishes, without an embedding, when the model is unavailable", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await createEvent(organizerId, input());
    fakeLLM.failWith("rate_limited");

    await publishEvent(id);

    expect(await stored(id)).toMatchObject({ status: "published", embedding: null });
    expect(error).toHaveBeenCalled();
  });

  it("gives up on a slow model after the visitor timeout and publishes anyway", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await createEvent(organizerId, input());
    let called!: () => void;
    const embedding = new Promise<void>((resolve) => (called = resolve));
    vi.spyOn(fakeProvider, "embed").mockImplementation(() => {
      // Faked only from here, so the database's own timers are left alone.
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      called();
      return new Promise<never>(() => {});
    });

    const published = publishEvent(id);
    await embedding;
    await vi.advanceTimersByTimeAsync(LIMITS.llmTimeoutMs);
    vi.useRealTimers();
    await published;

    expect(await stored(id)).toMatchObject({ status: "published", embedding: null });
  });

  it.each([
    ["no vector", []],
    ["an empty vector", [[]]],
  ])("publishes without an embedding when the model returns %s", async (_name, vectors) => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await createEvent(organizerId, input());
    vi.spyOn(fakeProvider, "embed").mockResolvedValue(vectors);

    await publishEvent(id);

    expect(await stored(id)).toMatchObject({ status: "published", embedding: null });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("invalid_output"), expect.anything());
  });

  it("publishes without calling the model once the site's daily allowance is spent", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { id } = await createEvent(organizerId, input());
    for (let i = 0; i < env.LLM_DAILY_CAP; i++) await spendModelCall();
    const embed = vi.spyOn(fakeProvider, "embed");

    await publishEvent(id);

    expect(embed).not.toHaveBeenCalled();
    expect(await stored(id)).toMatchObject({ status: "published", embedding: null });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("allowance"));
  });

  it("spends one model call from the daily allowance", async () => {
    const { id } = await createEvent(organizerId, input());
    await publishEvent(id);
    const [row] = await db.select().from(rateCounters).where(eq(rateCounters.key, "llm:daily"));
    expect(row.count).toBe(1);
  });

  it("propagates errors that are not the model's", async () => {
    const { id } = await createEvent(organizerId, input());
    vi.spyOn(fakeProvider, "embed").mockRejectedValue(new Error("boom"));

    await expect(publishEvent(id)).rejects.toThrow("boom");
    expect((await stored(id)).status).toBe("draft");
  });

  it.each(["00000000-0000-4000-8000-000000000000", "not-a-uuid"])(
    "rejects the unknown event %s",
    async (id) => {
      await expect(publishEvent(id)).rejects.toThrow("not found");
    },
  );
});
