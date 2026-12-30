import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/server/db/client";
import { searchLogs } from "@/server/db/schema";
import { getInsights } from "@/server/insights";
import { resetDb } from "../helpers/db";

const NOW = new Date("2030-01-08T12:00:00+01:00");
const HOUR_MS = 60 * 60 * 1000;
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS);

type Log = Partial<typeof searchLogs.$inferInsert>;

function log(overrides: Log = {}) {
  return db.insert(searchLogs).values({
    query: "something in Lekki",
    parsed: { areas: [], categories: [], freeOnly: false, freeText: "" },
    path: "smart",
    latencyMs: 300,
    ipHash: "a".repeat(32),
    createdAt: hoursAgo(1),
    ...overrides,
  });
}

const filters = (areas: string[], categories: string[], freeText = "") => ({
  areas,
  categories,
  freeOnly: false,
  freeText,
});

beforeEach(resetDb);

describe("getInsights", () => {
  it("insights never include raw query text", async () => {
    const secrets = ["zebraquokka", "marmalade-heron", "tangerine owl 4471"];
    for (const [index, secret] of secrets.entries()) {
      await log({
        query: `${secret} in Lekki under 10k`,
        // The parsed free text is the visitor's own words too.
        parsed: { ...filters(["Lekki"], ["music"], secret), maxPriceKobo: 1_000_000 },
        path: index === 0 ? "fallback" : "smart",
      });
    }

    const serialised = JSON.stringify(await getInsights(7, NOW));

    expect(serialised).toContain("Lekki");
    for (const secret of secrets) {
      for (const word of secret.split(/[\s-]+/)) expect(serialised).not.toContain(word);
    }
    expect(serialised).not.toContain("under 10k");
  });

  it("fallbackRate and percentiles computed correctly", async () => {
    // 100, 200, ... 1000 ms, of which three fell back.
    for (let i = 1; i <= 10; i++) {
      await log({ latencyMs: i * 100, path: i <= 3 ? "fallback" : "smart" });
    }
    // Outside the window: 8 days old, and from the future.
    await log({ latencyMs: 99_999, path: "fallback", createdAt: hoursAgo(8 * 24) });
    await log({ latencyMs: 99_999, path: "fallback", createdAt: hoursAgo(-1) });

    const insights = await getInsights(7, NOW);

    expect(insights.searches).toBe(10);
    expect(insights.fallbackRate).toBeCloseTo(0.3);
    // Linear interpolation between the closest ranks.
    expect(insights.p50Ms).toBe(550);
    expect(insights.p95Ms).toBe(955);
  });

  it("counts a search made exactly at the start of the window", async () => {
    await log({ createdAt: hoursAgo(7 * 24) });
    await log({ createdAt: hoursAgo(7 * 24 + 1) });

    expect((await getInsights(7, NOW)).searches).toBe(1);
  });

  it("ranks areas and categories by how many searches asked for them", async () => {
    await log({ parsed: filters(["Yaba", "Lekki"], ["tech"]) });
    await log({ parsed: filters(["Lekki"], ["music", "nightlife"]) });
    await log({ parsed: filters(["Lekki", "Ikeja"], ["music"]) });
    await log({ parsed: filters(["Ikeja"], []) });
    await log({ parsed: filters([], []) });
    await log({ parsed: null });
    // Only known names are ever counted, whatever a row holds.
    await log({ parsed: { areas: ["My house"], categories: "music" } });
    await log({ parsed: filters(["Surulere"], ["food"]), createdAt: hoursAgo(10 * 24) });

    const { topAreas, topCategories, searches } = await getInsights(7, NOW);

    expect(searches).toBe(7);
    expect(topAreas).toEqual([
      { area: "Lekki", count: 3 },
      { area: "Ikeja", count: 2 },
      { area: "Yaba", count: 1 },
    ]);
    expect(topCategories).toEqual([
      { category: "music", count: 2 },
      { category: "nightlife", count: 1 },
      { category: "tech", count: 1 },
    ]);
  });

  it("keeps the five most asked for", async () => {
    const areas = ["Lekki", "Yaba", "Ikeja", "Ajah", "Festac", "Gbagada"];
    for (const [index, area] of areas.entries()) {
      for (let i = 0; i <= index; i++) await log({ parsed: filters([area], []) });
    }

    const { topAreas } = await getInsights(7, NOW);

    expect(topAreas.map(({ area }) => area)).toEqual(["Gbagada", "Festac", "Ajah", "Ikeja", "Yaba"]);
  });

  it("reports a week with no searches as zero, with no latency", async () => {
    await log({ createdAt: hoursAgo(8 * 24) });

    expect(await getInsights(7, NOW)).toEqual({
      searches: 0,
      fallbackRate: 0,
      p50Ms: null,
      p95Ms: null,
      topAreas: [],
      topCategories: [],
    });
  });
});
