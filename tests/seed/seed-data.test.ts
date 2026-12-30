import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { AREAS, CATEGORIES } from "@/lib/constants";
import { SeedFile, type SeedEvent } from "@/server/seed-schema";

const raw: unknown = JSON.parse(readFileSync("seed/events.json", "utf8"));

const isSoldOut = ({ tiers }: SeedEvent) => tiers.every((t) => t.baselineSold === t.capacity);
const soldShare = ({ tiers }: SeedEvent) =>
  tiers.reduce((sum, t) => sum + t.baselineSold, 0) / tiers.reduce((sum, t) => sum + t.capacity, 0);

describe("seed data meets distribution rules", () => {
  const events = SeedFile.parse(raw);
  const count = (test: (event: SeedEvent) => boolean) => events.filter(test).length;

  it("has 150 events in the next 8 weeks", () => {
    expect(events).toHaveLength(150);
    for (const { dayOffset } of events) {
      expect(dayOffset).toBeGreaterThanOrEqual(1);
      expect(dayOffset).toBeLessThanOrEqual(56);
    }
  });

  it("has at least 6 sold-out and 10 nearly sold-out events", () => {
    expect(count(isSoldOut)).toBeGreaterThanOrEqual(6);
    expect(count((e) => !isSoldOut(e) && soldShare(e) >= 0.9)).toBeGreaterThanOrEqual(10);
  });

  it.each(AREAS)("has at least 5 events in %s", (area) => {
    expect(count((e) => e.area === area)).toBeGreaterThanOrEqual(5);
  });

  it.each(CATEGORIES)("has at least 5 %s events", (category) => {
    expect(count((e) => e.category === category)).toBeGreaterThanOrEqual(5);
  });

  it("has at least 15 free events", () => {
    expect(count((e) => e.tiers.every((t) => t.priceKobo === 0))).toBeGreaterThanOrEqual(15);
  });

  it("keeps each venue in one neighbourhood", () => {
    const areaOf = new Map(events.map((e) => [e.venue, e.area]));
    expect(events.filter((e) => areaOf.get(e.venue) !== e.area)).toEqual([]);
  });

  it("answers the headline prompt: Lekki live music under ₦10k on the first Friday", () => {
    // dayOffset counts from a Wednesday, so 2 is "this Friday".
    const fits = events.filter(
      (e) =>
        e.area === "Lekki" &&
        e.category === "music" &&
        e.dayOffset === 2 &&
        e.tiers.some((t) => t.priceKobo <= 1_000_000 && t.baselineSold < t.capacity),
    );
    expect(fits.map((e) => e.title).sort()).toEqual([
      "Acoustic Sundowner by the Water",
      "Jazz Quartet in the Courtyard",
    ]);
  });

  it("names no day of the week, since dates are set when the seed is loaded", () => {
    const day = /\b(mon|tues|wednes|thurs|fri|satur|sun)day|\bweekend\b/i;
    expect(events.filter((e) => day.test(`${e.title} ${e.description}`))).toEqual([]);
  });
});

describe("SeedFile", () => {
  const [first] = raw as SeedEvent[];
  const [tier] = first.tiers;

  it.each([
    ["an unknown area", { area: "Mars" }],
    ["a price over ₦50,000", { tiers: [{ ...tier, priceKobo: 5_000_001 }] }],
    ["more sold than capacity", { tiers: [{ ...tier, baselineSold: tier.capacity + 1 }] }],
    ["two tiers with one name", { tiers: [tier, tier] }],
    ["a bad start time", { startTime: "25:00" }],
  ])("rejects %s", (_name, change) => {
    expect(SeedFile.safeParse([{ ...first, ...change }]).success).toBe(false);
  });

  it("rejects two titles with one slug", () => {
    const twin = { ...first, title: first.title.toUpperCase() };
    expect(SeedFile.safeParse([first, twin]).success).toBe(false);
  });
});
