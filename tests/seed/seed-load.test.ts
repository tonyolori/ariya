import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { slugify } from "@/lib/slug";
import { db } from "@/server/db/client";
import { events, orders, organizers, ticketTiers } from "@/server/db/schema";
import { fakeLLM, fakeProvider } from "@/server/llm/fake";
import { SeedFile } from "@/server/seed-schema";
import { loadSeed } from "../../scripts/seed";
import { resetDb } from "../helpers/db";

const seed = SeedFile.parse(JSON.parse(readFileSync("seed/events.json", "utf8")));
// 23:30 UTC is already the 3rd in Lagos.
const NOW = new Date("2030-01-02T23:30:00Z");

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
});

const bySlug = async (slug: string) =>
  (await db.select().from(events).where(eq(events.slug, slug)))[0];

describe("loadSeed", () => {
  it("loads published, embedded events dated from the Lagos date of now", async () => {
    const embed = vi.spyOn(fakeProvider, "embed");

    await loadSeed(NOW);

    const rows = await db.select().from(events);
    expect(rows).toHaveLength(seed.length);
    expect(rows.every((e) => e.isSeed && e.status === "published" && e.embedding)).toBe(true);
    expect(embed.mock.calls.every(([, purpose]) => purpose === "document")).toBe(true);

    const [sample] = seed;
    const event = await bySlug(slugify(sample.title));
    const day = new Date(Date.UTC(2030, 0, 3 + sample.dayOffset)).toISOString().slice(0, 10);
    const startsAt = new Date(`${day}T${sample.startTime}:00+01:00`);
    expect(event.startsAt).toEqual(startsAt);
    expect(event.endsAt).toEqual(new Date(startsAt.getTime() + sample.durationHours * 3_600_000));

    const tiers = await db.select().from(ticketTiers);
    expect(tiers).toHaveLength(seed.flatMap((e) => e.tiers).length);
    expect(tiers.every((t) => t.sold === t.baselineSold)).toBe(true);
    const names = await db.select().from(organizers);
    expect(names).toHaveLength(new Set(seed.map((e) => e.organizer)).size);
    embed.mockRestore();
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

  it("writes nothing when the embeddings fail", async () => {
    fakeLLM.failWith("rate_limited");

    await expect(loadSeed(NOW)).rejects.toThrow("rate_limited");
    expect(await db.select().from(events)).toEqual([]);
  });
});
