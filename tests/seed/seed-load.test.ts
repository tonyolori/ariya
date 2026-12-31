import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { slugify } from "@/lib/slug";
import { db } from "@/server/db/client";
import { events, orders, organizers, ticketTiers } from "@/server/db/schema";
import { fakeLLM, fakeProvider } from "@/server/llm/fake";
import { SeedFile } from "@/server/seed-schema";
import { runDaily } from "@/server/maintenance";
import { loadSeed } from "../../scripts/seed";
import { makeEvent, makeTier, resetDb } from "../helpers/db";

const seed = SeedFile.parse(JSON.parse(readFileSync("seed/events.json", "utf8")));
// 23:30 UTC is already the 3rd in Lagos.
const NOW = new Date("2030-01-02T23:30:00Z");

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
});

const lagosParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Lagos",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function lagos(date: Date) {
  const parts = Object.fromEntries(lagosParts.formatToParts(date).map((p) => [p.type, p.value]));
  return { weekday: parts.weekday, time: `${parts.hour}:${parts.minute}` };
}

const lagosDay = (date: Date) => Math.floor((date.getTime() + 3_600_000) / 86_400_000);

// Offsets are authored against a Wednesday, so an offset of 0 would be a Wednesday.
const AUTHORED_FROM_WEDNESDAY = ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue"];

const authored = seed.map((event) => ({
  slug: slugify(event.title),
  weekday: AUTHORED_FROM_WEDNESDAY[event.dayOffset % 7],
  time: event.startTime,
}));

/** The stored weekday and time of every seed event, in the file's order. */
async function storedSchedule() {
  const rows = new Map((await db.select().from(events)).map((row) => [row.slug, row]));
  return seed.map((event) => {
    const slug = slugify(event.title);
    return { slug, ...lagos(rows.get(slug)!.startsAt) };
  });
}

const bySlug = async (slug: string) =>
  (await db.select().from(events).where(eq(events.slug, slug)))[0];

describe("loadSeed", () => {
  it("loads published, embedded events at their authored times", async () => {
    const embed = vi.spyOn(fakeProvider, "embed");

    await loadSeed(NOW);

    const rows = await db.select().from(events);
    expect(rows).toHaveLength(seed.length);
    expect(rows.every((e) => e.isSeed && e.status === "published" && e.embedding)).toBe(true);
    expect(embed.mock.calls.every(([, purpose]) => purpose === "document")).toBe(true);

    const [sample] = seed;
    const event = await bySlug(slugify(sample.title));
    expect(lagos(event.startsAt).time).toBe(sample.startTime);
    expect(event.endsAt).toEqual(
      new Date(event.startsAt.getTime() + sample.durationHours * 3_600_000),
    );

    const tiers = await db.select().from(ticketTiers);
    expect(tiers).toHaveLength(seed.flatMap((e) => e.tiers).length);
    expect(tiers.every((t) => t.sold === t.baselineSold)).toBe(true);
    const names = await db.select().from(organizers);
    expect(names).toHaveLength(new Set(seed.map((e) => e.organizer)).size);
    embed.mockRestore();
  });

  it.each([
    ["Wednesday", "2030-01-02T12:00:00+01:00"],
    ["Saturday, just after midnight in Lagos", "2030-01-04T23:30:00Z"],
    ["Monday", "2030-01-07T12:00:00+01:00"],
  ])("keeps authored weekdays and times when loaded on a %s", async (_day, at) => {
    const now = new Date(at);

    await loadSeed(now);

    expect(await storedSchedule()).toEqual(authored);
    for (const { startsAt } of await db.select().from(events)) {
      const ahead = lagosDay(startsAt) - lagosDay(now);
      expect(ahead).toBeGreaterThanOrEqual(1);
      expect(ahead).toBeLessThanOrEqual(60);
    }
  });

  it("dates events exactly dayOffset days ahead on a Wednesday", async () => {
    const now = new Date("2030-01-02T12:00:00+01:00");

    await loadSeed(now);

    const rows = new Map((await db.select().from(events)).map((row) => [row.slug, row]));
    expect(seed.map((e) => lagosDay(rows.get(slugify(e.title))!.startsAt) - lagosDay(now))).toEqual(
      seed.map((e) => e.dayOffset),
    );
  });

  it("keeps authored weekdays through the daily roll forward", async () => {
    await loadSeed(NOW);

    const { rolled } = await runDaily(new Date(NOW.getTime() + 75 * 86_400_000));

    expect(rolled).toBe(seed.length);
    expect(await storedSchedule()).toEqual(authored);
  });

  it("is idempotent, keeping ids and counting paid orders on top of the baseline", async () => {
    await loadSeed(NOW);
    const [sample] = seed;
    const before = await bySlug(slugify(sample.title));
    const [tier] = await db.select().from(ticketTiers).where(eq(ticketTiers.eventId, before.id));
    await db.insert(orders).values({
      tierId: tier.id,
      eventId: before.id,
      quantity: 2,
      amountKobo: 0,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: "a".repeat(32),
      status: "paid",
      expiresAt: NOW,
      paymentReference: "ariya-test",
    });
    const counts = async () => [
      (await db.select().from(events)).length,
      (await db.select().from(ticketTiers)).length,
      (await db.select().from(organizers)).length,
    ];
    const first = await counts();

    await loadSeed(new Date("2030-02-01T12:00:00Z"));

    expect(await counts()).toEqual(first);
    const after = await bySlug(before.slug);
    expect(after.id).toBe(before.id);
    expect(after.startsAt.getTime()).toBeGreaterThan(before.startsAt.getTime());
    const [reloaded] = await db.select().from(ticketTiers).where(eq(ticketTiers.id, tier.id));
    expect(reloaded.sold).toBe(Math.min(tier.capacity, tier.baselineSold + 2));
    expect(await db.select().from(orders)).toHaveLength(1);
  });

  it("retires seed events no longer in the file, keeping ones with live orders unpublished", async () => {
    await loadSeed(NOW);
    const renamed = await makeEvent({ slug: "rooftop-raggae-and-roots-evening", isSeed: true });
    const bought = await makeEvent({ slug: "an-old-title", isSeed: true });
    const visitorOwn = await makeEvent({ slug: "not-seed-at-all" });
    const tier = await makeTier(bought.id);
    await db.insert(orders).values({
      tierId: tier.id,
      eventId: bought.id,
      quantity: 1,
      amountKobo: tier.priceKobo,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: "a".repeat(32),
      status: "paid",
      expiresAt: NOW,
      paymentReference: "ariya-stale",
    });

    await loadSeed(NOW);

    const left = new Map((await db.select().from(events)).map((row) => [row.id, row]));
    expect(left.has(renamed.id)).toBe(false);
    expect(left.get(bought.id)?.status).toBe("draft");
    expect(left.get(visitorOwn.id)?.status).toBe("published");
    expect(await db.select().from(orders)).toHaveLength(1);
    expect([...left.values()].filter((row) => row.isSeed && row.status === "published")).toHaveLength(
      seed.length,
    );
  });

  it("spells the reggae evening right", () => {
    const titles = seed.map((event) => event.title);
    expect(titles).toContain("Rooftop Reggae and Roots Evening");
    expect(titles.join(" ")).not.toMatch(/raggae/i);
  });

  it("writes nothing when the embeddings fail", async () => {
    fakeLLM.failWith("rate_limited");

    await expect(loadSeed(NOW)).rejects.toThrow("rate_limited");
    expect(await db.select().from(events)).toEqual([]);
  });
});
