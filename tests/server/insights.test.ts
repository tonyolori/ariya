import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/server/db/client";
import { searchLogs } from "@/server/db/schema";
import { figuresShown, getInsights, MIN_SAMPLE } from "@/server/insights";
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

  it("times the model's own answers apart from repeats, filter changes and keywords", async () => {
    // Model answers at 1000, 2000, ... 10000 ms.
    for (let i = 1; i <= 10; i++) await log({ latencyMs: i * 1000, answerKind: "model" });
    await log({ latencyMs: 8, answerKind: "cache" });
    await log({ latencyMs: 20, answerKind: "filters", isEdit: true });
    await log({ latencyMs: 40, answerKind: "keyword", path: "fallback", fallbackReason: "daily_budget" });
    // Logged before answers were labelled: counted, but in no timing.
    await log({ latencyMs: 5, answerKind: null, path: "fallback" });
    // Outside the window: 8 days old, and from the future.
    await log({ latencyMs: 99_999, answerKind: "model", createdAt: hoursAgo(8 * 24) });
    await log({ latencyMs: 99_999, answerKind: "model", createdAt: hoursAgo(-1) });

    const insights = await getInsights(7, NOW);

    expect(insights.searches).toBe(14);
    expect(insights.kinds).toEqual({ model: 10, cache: 1, filters: 1, keyword: 1, unknown: 1 });
    // Linear interpolation between the closest ranks.
    expect(insights.modelP50Ms).toBe(5500);
    expect(insights.modelP95Ms).toBe(9550);
    // Keyword answers often waited on the model first, so they time neither figure.
    expect(insights.otherP50Ms).toBe(14);
  });

  it("rates fallbacks over the searches that needed the model, with why", async () => {
    for (let i = 0; i < 6; i++) await log({ answerKind: "model" });
    await log({ answerKind: "keyword", path: "fallback", fallbackReason: "ip_limit" });
    await log({ answerKind: "keyword", path: "fallback", fallbackReason: "daily_budget" });
    await log({ answerKind: "keyword", path: "fallback", fallbackReason: "deadline" });
    await log({ answerKind: "keyword", path: "fallback", fallbackReason: "unavailable" });
    // Neither needed the model, so neither is in the rate.
    await log({ answerKind: "cache" });
    await log({ answerKind: "filters", isEdit: true });
    await log({ answerKind: null, path: "fallback" });

    const insights = await getInsights(7, NOW);

    expect(insights.neededModel).toBe(10);
    expect(insights.fallbacks).toBe(4);
    expect(insights.fallbackRate).toBeCloseTo(0.4);
    expect(insights.fallbackReasons).toEqual({ limits: 2, timeouts: 1, unavailable: 1 });
  });

  it("counts visitors by hashed address", async () => {
    await log({ ipHash: "a".repeat(32) });
    await log({ ipHash: "a".repeat(32) });
    await log({ ipHash: "b".repeat(32) });

    const insights = await getInsights(7, NOW);

    expect([insights.searches, insights.visitors]).toEqual([3, 2]);
    expect(JSON.stringify(insights)).not.toContain("a".repeat(32));
  });

  it("counts a search made exactly at the start of the window", async () => {
    await log({ createdAt: hoursAgo(7 * 24) });
    await log({ createdAt: hoursAgo(7 * 24 + 1) });

    expect((await getInsights(7, NOW)).searches).toBe(1);
  });

  it("ranks areas and categories by how many typed searches asked for them", async () => {
    await log({ parsed: filters(["Yaba", "Lekki"], ["tech"]) });
    await log({ parsed: filters(["Lekki"], ["music", "nightlife"]) });
    await log({ parsed: filters(["Lekki", "Ikeja"], ["music"]) });
    await log({ parsed: filters(["Ikeja"], []) });
    await log({ parsed: filters([], []) });
    await log({ parsed: null });
    // Only known names are ever counted, whatever a row holds.
    await log({ parsed: { areas: ["My house"], categories: "music" } });
    await log({ parsed: filters(["Surulere"], ["food"]), createdAt: hoursAgo(10 * 24) });
    // A filter change re-runs the same names: not counted again.
    await log({ parsed: filters(["Lekki"], ["music"]), isEdit: true });

    const insights = await getInsights(7, NOW);

    expect([insights.searches, insights.typed]).toEqual([8, 7]);
    expect(insights.topAreas).toEqual([
      { name: "Lekki", count: 3, rank: 1 },
      { name: "Ikeja", count: 2, rank: 2 },
      { name: "Yaba", count: 1, rank: 3 },
    ]);
    expect(insights.topCategories).toEqual([
      { name: "music", count: 2, rank: 1 },
      { name: "nightlife", count: 1, rank: 2 },
      { name: "tech", count: 1, rank: 2 },
    ]);
    expect([insights.noArea, insights.noCategory]).toEqual([3, 4]);
  });

  it("keeps the five most asked for, with ties, and says how many there were", async () => {
    const areas = ["Lekki", "Yaba", "Ikeja", "Ajah", "Festac", "Gbagada", "Surulere"];
    const times = [1, 1, 2, 3, 4, 5, 6];
    for (const [index, area] of areas.entries()) {
      for (let i = 0; i < times[index]; i++) await log({ parsed: filters([area], []) });
    }

    const { topAreas, areasNamed } = await getInsights(7, NOW);

    // Lekki and Yaba tie for sixth, past the cut-off; the next test keeps a tie at the cut-off.
    expect(topAreas.map(({ name, rank }) => `${rank} ${name}`)).toEqual([
      "1 Surulere",
      "2 Gbagada",
      "3 Festac",
      "4 Ajah",
      "5 Ikeja",
    ]);
    expect(areasNamed).toBe(7);
  });

  it("includes every place tied at the cut-off", async () => {
    for (const area of ["Lekki", "Yaba", "Ikeja", "Ajah", "Festac", "Gbagada"]) await log({ parsed: filters([area], []) });

    const { topAreas } = await getInsights(7, NOW);

    expect(topAreas).toHaveLength(6);
    expect(new Set(topAreas.map(({ rank }) => rank))).toEqual(new Set([1]));
  });

  it("reports a week with no searches as zero, with no latency", async () => {
    await log({ createdAt: hoursAgo(8 * 24) });

    expect(await getInsights(7, NOW)).toEqual({
      searches: 0,
      visitors: 0,
      typed: 0,
      kinds: { model: 0, cache: 0, filters: 0, keyword: 0, unknown: 0 },
      neededModel: 0,
      fallbacks: 0,
      fallbackRate: 0,
      fallbackReasons: { limits: 0, timeouts: 0, unavailable: 0 },
      modelP50Ms: null,
      modelP95Ms: null,
      otherP50Ms: null,
      topAreas: [],
      topCategories: [],
      areasNamed: 0,
      categoriesNamed: 0,
      noArea: 0,
      noCategory: 0,
    });
  });
});

describe("figuresShown", () => {
  const base = { kinds: { model: 0, cache: 0, filters: 0, keyword: 0, unknown: 0 }, neededModel: 0 };

  it("shows p50 from the first model answer, but p95 and the fallback share only from 20", () => {
    expect(figuresShown(base)).toEqual({ p50: false, p95: false, fallback: false });
    expect(figuresShown({ kinds: { ...base.kinds, model: 1 }, neededModel: 1 })).toEqual({
      p50: true,
      p95: false,
      fallback: false,
    });
    expect(figuresShown({ kinds: { ...base.kinds, model: 19 }, neededModel: 25 })).toEqual({
      p50: true,
      p95: false,
      fallback: true,
    });
    expect(figuresShown({ kinds: { ...base.kinds, model: MIN_SAMPLE }, neededModel: MIN_SAMPLE })).toEqual({
      p50: true,
      p95: true,
      fallback: true,
    });
  });
});
