import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import { LimitError } from "@/server/errors";
import { db } from "@/server/db/client";
import { rateCounters, sandboxes, searchCache, searchLogs } from "@/server/db/schema";
import { fakeLLM, fakeProvider } from "@/server/llm/fake";
import { LLMError } from "@/server/llm/provider";
import { hit } from "@/server/ratelimit";
import { groundedReasons } from "@/server/search/reasons";
import type { EventHit } from "@/server/search/retrieve";
import { searchEvents } from "@/server/search/search";
import { makeEvent, makeTier, resetDb } from "../../helpers/db";

const NOW = new Date("2030-01-01T12:00:00+01:00");
const anon = { sandboxId: null };
const IP = "a".repeat(32);
const NOTICE = "Smart search is resting; showing keyword results.";

const later = (ms: number) => new Date(NOW.getTime() + ms);

/** Spends the whole site's model allowance for the day of `at`. */
const spendAllowanceFor = (at: Date) =>
  db.insert(rateCounters).values({
    key: "llm:daily",
    windowStart: new Date(Math.floor(at.getTime() / 86_400_000) * 86_400_000),
    count: env.LLM_DAILY_CAP,
  });

async function seed(overrides: NonNullable<Parameters<typeof makeEvent>[0]> = {}) {
  const event = await makeEvent({ title: "Jazz night", ...overrides });
  await makeTier(event.id);
  return event;
}

const search = (query: string, overrides: Partial<Parameters<typeof searchEvents>[0]> = {}) =>
  searchEvents({ query, ipHash: IP, viewer: anon, now: NOW, ...overrides });

/** Answers the reasons request with `reasons`, and every parse with `filters`. */
function respond(reasons: { eventId: string; reason: string }[], filters: object = {}) {
  fakeLLM.respondWith(({ prompt }) => (prompt.includes('"eventId"') ? { reasons } : filters));
}

const asHit = (id: string): EventHit => ({
  id,
  slug: id,
  title: `Event ${id}`,
  venue: "Test Hall",
  area: "Yaba",
  startsAt: new Date("2030-01-04T19:00:00+01:00"),
  minPriceKobo: 750_000,
  category: "music",
  soldOut: false,
  ownedBySandbox: false,
});

beforeEach(async () => {
  await resetDb();
  fakeLLM.reset();
  // Fallbacks are expected here; keep their warnings out of the output.
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("smart path", () => {
  it("returns parsed filters and hits with their reasons", async () => {
    const event = await seed({ area: "Lekki" });
    await seed({ title: "Elsewhere", area: "Ikeja" });
    respond([{ eventId: event.id, reason: "Jazz in Lekki." }], {
      areas: ["Lekki"],
      freeText: "jazz",
    });

    const result = await search("jazz in lekki");

    expect(result.path).toBe("smart");
    expect(result.notice).toBeUndefined();
    expect(result.filters).toMatchObject({ areas: ["Lekki"], freeText: "jazz" });
    expect(result.hits).toMatchObject([{ id: event.id, reason: "Jazz in Lekki." }]);
    expect(fakeLLM.calls).toBe(2);
    // Parse, embed and reasons: three model calls, all from the daily allowance.
    const [budget] = await db.select().from(rateCounters).where(eq(rateCounters.key, "llm:daily"));
    expect(budget.count).toBe(3);
  });

  it("cache hit skips LLM on identical query", async () => {
    const event = await seed();
    respond([{ eventId: event.id, reason: "Jazz." }], {
      when: { kind: "tomorrow" },
      freeText: "jazz",
    });
    await seed({ title: "Jazz tomorrow", startsAt: new Date("2030-01-02T19:00:00+01:00") });
    const first = await search("  Jazz   TOMORROW ");
    const embed = vi.spyOn(fakeProvider, "embed");
    fakeLLM.calls = 0;

    const second = await search("jazz tomorrow", { now: later(60_000) });

    expect(fakeLLM.calls).toBe(0);
    expect(embed).not.toHaveBeenCalled();
    expect(second).toEqual(first);
    expect(second.filters.dateFrom).toBeInstanceOf(Date);
    expect(second.hits[0].startsAt).toBeInstanceOf(Date);
    // The hit spent no model call and no smart search; only the all-searches limit counted it.
    const counters = await db.select().from(rateCounters).orderBy(rateCounters.key);
    expect(counters.map((row) => [row.key, row.count])).toEqual([
      ["llm:daily", 3],
      [`search:all:${IP}`, 2],
      [`search:ip:${IP}`, 1],
    ]);
  });

  it("asks the model again once the cache entry expires", async () => {
    await search("jazz");
    fakeLLM.calls = 0;
    await search("jazz", { now: later(LIMITS.searchCacheMinutes * 60_000) });
    expect(fakeLLM.calls).toBeGreaterThan(0);
  });

  it("does not reuse a cache entry on another Lagos day", async () => {
    await search("jazz", { now: new Date("2030-01-01T23:59:00+01:00") });
    fakeLLM.calls = 0;
    await search("jazz", { now: new Date("2030-01-02T00:01:00+01:00") });
    expect(fakeLLM.calls).toBeGreaterThan(0);
  });

  it("never serves one sandbox's cached results to another visitor", async () => {
    const [a, b] = await db
      .insert(sandboxes)
      .values([1, 2].map(() => ({ ipHash: IP, expiresAt: later(86_400_000) })))
      .returning();
    const event = await seed({ sandboxId: a.id });

    const own = await search("jazz", { viewer: { sandboxId: a.id } });
    const neighbour = await search("jazz", { viewer: { sandboxId: b.id } });
    const visitor = await search("jazz");

    expect(own.hits.map((found) => found.id)).toEqual([event.id]);
    expect(neighbour.hits).toEqual([]);
    expect(visitor.hits).toEqual([]);
  });
});

describe("fallback", () => {
  it.each(["timeout", "rate_limited", "invalid_output", "unavailable"] as const)(
    "LLM %s falls back with notice and still returns hits",
    async (kind) => {
      const event = await seed({ area: "Lekki" });
      fakeLLM.failWith(kind);

      const result = await search("jazz in lekki");

      expect(result).toMatchObject({ path: "fallback", notice: NOTICE });
      expect(result.filters.areas).toEqual(["Lekki"]);
      expect(result.hits.map((found) => found.id)).toEqual([event.id]);
      expect(await db.select().from(searchCache)).toEqual([]);
    },
  );

  it("drops the free text when it matches nothing", async () => {
    const event = await seed();
    fakeLLM.failWith("timeout");

    const result = await search("something mellow");

    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
  });

  const spendAllowance = () =>
    db.insert(rateCounters).values({
      key: "llm:daily",
      windowStart: new Date("2030-01-01T00:00:00Z"),
      count: env.LLM_DAILY_CAP,
    });

  it("daily model allowance spent → fallback without calling LLM", async () => {
    await seed();
    await spendAllowance();
    const embed = vi.spyOn(fakeProvider, "embed");

    const result = await search("jazz");

    expect(result).toMatchObject({ path: "fallback", notice: NOTICE });
    expect(result.hits).toHaveLength(1);
    expect(fakeLLM.calls).toBe(0);
    expect(embed).not.toHaveBeenCalled();
  });

  it("per-IP limit reached → fallback, leaving the daily allowance untouched", async () => {
    for (let i = 0; i < LIMITS.searchesPerHourPerIp; i++) {
      await hit(`search:ip:${IP}`, LIMITS.searchesPerHourPerIp, 3600, NOW);
    }

    const result = await search("jazz");

    expect(result.path).toBe("fallback");
    expect(fakeLLM.calls).toBe(0);
    const keys = (await db.select().from(rateCounters)).map((row) => row.key).sort();
    expect(keys).toEqual([`search:all:${IP}`, `search:ip:${IP}`]);
  });

  it("keeps the parsed filters when the allowance runs out before the embed", async () => {
    const event = await seed({ area: "Lekki" });
    await seed({ title: "Jazz elsewhere", area: "Ikeja" });
    respond([], { areas: ["Lekki"], freeText: "jazz" });
    // One call left: the parse gets it, the embed does not.
    await db.insert(rateCounters).values({
      key: "llm:daily",
      windowStart: new Date("2030-01-01T00:00:00Z"),
      count: env.LLM_DAILY_CAP - 1,
    });
    const embed = vi.spyOn(fakeProvider, "embed");

    const result = await search("jazz in lekki");

    expect(fakeLLM.calls).toBe(1);
    expect(embed).not.toHaveBeenCalled();
    expect(result).toMatchObject({ path: "fallback", notice: NOTICE });
    expect(result.filters).toMatchObject({ areas: ["Lekki"], freeText: "jazz" });
    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
  });

  it("skips the reasons, not the results, when the allowance runs out after the embed", async () => {
    const event = await seed();
    respond([{ eventId: event.id, reason: "Jazz." }], { freeText: "jazz" });
    await db.insert(rateCounters).values({
      key: "llm:daily",
      windowStart: new Date("2030-01-01T00:00:00Z"),
      count: env.LLM_DAILY_CAP - 2,
    });

    const result = await search("jazz");

    expect(result.path).toBe("smart");
    expect(result.hits).toMatchObject([{ id: event.id }]);
    expect(result.hits[0].reason).toBeUndefined();
    expect(fakeLLM.calls).toBe(1);
  });

  it("refuses past 120 searches an hour from one address, cached ones included", async () => {
    for (let i = 0; i < LIMITS.allSearchesPerHourPerIp; i++) {
      await hit(`search:all:${IP}`, LIMITS.allSearchesPerHourPerIp, 3600, NOW);
    }

    await expect(search("jazz")).rejects.toThrow(LimitError);
    await expect(search("jazz", { skipLLM: { filters: { areas: [], categories: [], freeOnly: false, freeText: "" } } })).rejects.toThrow(LimitError);
    expect(await db.select().from(searchLogs)).toEqual([]);
    await expect(search("jazz", { ipHash: "b".repeat(32) })).resolves.toBeDefined();
  });

  it("keeps the parsed filters when the parse succeeds but the embed fails", async () => {
    const event = await seed({ area: "Lekki" });
    await seed({ title: "Jazz elsewhere", area: "Ikeja" });
    respond([], { areas: ["Lekki"], freeText: "jazz" });
    vi.spyOn(fakeProvider, "embed").mockRejectedValue(new LLMError("unavailable"));

    const result = await search("jazz in lekki");

    expect(fakeLLM.calls).toBe(1);
    expect(result).toMatchObject({ path: "fallback", notice: NOTICE });
    expect(result.filters).toMatchObject({ areas: ["Lekki"], freeText: "jazz" });
    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
    expect(await db.select().from(searchCache)).toEqual([]);
  });

  it.each([
    ["no vectors", []],
    ["an empty vector", [[]]],
  ])("treats %s from the provider as invalid output", async (_name, vectors) => {
    const event = await seed();
    respond([], { freeText: "jazz" });
    vi.spyOn(fakeProvider, "embed").mockResolvedValue(vectors);

    const result = await search("jazz");

    expect(result).toMatchObject({ path: "fallback", notice: NOTICE });
    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
    expect(console.warn).toHaveBeenCalledWith("Smart search fell back: invalid_output");
    expect(await db.select().from(searchCache)).toEqual([]);
  });

  it("skips the reasons once the search's time budget is spent", async () => {
    const event = await seed();
    respond([{ eventId: event.id, reason: "Jazz." }], { freeText: "jazz" });
    const generate = fakeProvider.generateJson.bind(fakeProvider);
    vi.spyOn(fakeProvider, "generateJson").mockImplementation(async (options) => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      return generate(options);
    });

    const result = await search("jazz", { deadlineMs: 400 });

    expect(result.path).toBe("smart");
    expect(result.hits[0].reason).toBeUndefined();
    expect(fakeLLM.calls).toBe(1);
  });

  it("gives the embed only what is left of the budget, keeping the parsed filters", async () => {
    const event = await seed({ area: "Lekki" });
    respond([], { areas: ["Lekki"], freeText: "jazz" });
    const generate = fakeProvider.generateJson.bind(fakeProvider);
    vi.spyOn(fakeProvider, "generateJson").mockImplementation(async (options) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      return generate(options);
    });
    const embed = fakeProvider.embed.bind(fakeProvider);
    vi.spyOn(fakeProvider, "embed").mockImplementation(async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return embed(...args);
    });

    const started = performance.now();
    const result = await search("jazz in lekki", { deadlineMs: 250 });

    // Well under the 4 s a lone embed would be allowed.
    expect(performance.now() - started).toBeLessThan(600);
    expect(console.warn).toHaveBeenCalledWith("Smart search fell back: timeout");
    expect(result).toMatchObject({ path: "fallback", filters: { areas: ["Lekki"] } });
    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
  });

  it("propagates errors that are not the LLM's", async () => {
    vi.spyOn(fakeProvider, "embed").mockRejectedValue(new Error("boom"));
    await expect(search("jazz")).rejects.toThrow("boom");
  });
});

describe("skipLLM", () => {
  const filters = { areas: ["Lekki" as const], categories: [], freeOnly: false, freeText: "jazz" };

  it("re-runs retrieval with the given filters and never generates", async () => {
    const event = await seed({ area: "Lekki" });
    await seed({ area: "Ikeja" });
    const embed = vi.spyOn(fakeProvider, "embed");

    const first = await search("jazz in lekki", { skipLLM: { filters } });
    const second = await search("jazz in lekki", { skipLLM: { filters } });

    expect(first).toMatchObject({ path: "smart", filters });
    expect(first.notice).toBeUndefined();
    expect(first.hits.map((found) => [found.id, found.reason])).toEqual([[event.id, undefined]]);
    expect(second).toEqual(first);
    expect(fakeLLM.calls).toBe(0);
    expect(embed).toHaveBeenCalledTimes(1);
    expect(embed).toHaveBeenCalledWith(["jazz"], "query");
  });

  const chipSearch = (freeText: string, at = NOW) =>
    search("jazz", { now: at, skipLLM: { filters: { ...filters, freeText } } });
  const counters = async () =>
    (await db.select().from(rateCounters)).map((row) => [row.key, row.count]);

  it("falls back without embedding after 60 chip searches in an hour", async () => {
    const event = await seed({ area: "Lekki" });
    const embed = vi.spyOn(fakeProvider, "embed");
    for (let i = 1; i <= 60; i++) expect((await chipSearch(`jazz ${i}`)).path).toBe("smart");

    const refused = await chipSearch("jazz 61");

    expect(refused).toMatchObject({ path: "fallback", notice: NOTICE });
    expect(refused.filters).toEqual({ ...filters, freeText: "jazz 61" });
    expect(refused.hits.map((found) => found.id)).toEqual([event.id]);
    expect(embed).toHaveBeenCalledTimes(60);
    expect(fakeLLM.calls).toBe(0);
  });

  const paid = async () => (await counters()).filter(([key]) => key !== `search:all:${IP}`);

  it("counts chip searches per IP, apart from the smart search limits", async () => {
    await chipSearch("jazz");
    expect(await paid()).toEqual([
      [`search:chip:${IP}`, 1],
      ["llm:daily", 1],
    ]);
  });

  it("does not consume the limit on an embedding cache hit", async () => {
    await chipSearch("jazz");
    await chipSearch("jazz");
    expect(await paid()).toEqual([
      [`search:chip:${IP}`, 1],
      ["llm:daily", 1],
    ]);
  });

  it("uses keyword ranking, never labelled smart, once the daily allowance is spent", async () => {
    const event = await seed({ area: "Lekki" });
    await spendAllowanceFor(NOW);
    const embed = vi.spyOn(fakeProvider, "embed");

    const result = await chipSearch("salsa");

    expect(embed).not.toHaveBeenCalled();
    expect(result).toMatchObject({ path: "fallback", notice: NOTICE });
    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
  });

  it("still serves a cached embedding once the limit is reached", async () => {
    await chipSearch("jazz");
    for (let i = 0; i < 60; i++) await hit(`search:chip:${IP}`, 60, 3600, NOW);

    expect((await chipSearch("jazz")).path).toBe("smart");
    expect((await chipSearch("salsa")).path).toBe("fallback");
  });

  it("reuses the smart search's embedding when a chip is removed", async () => {
    await seed({ area: "Lekki" });
    respond([], { areas: ["Lekki"], freeText: "jazz" });
    const embed = vi.spyOn(fakeProvider, "embed");
    await search("jazz in lekki");

    const result = await search("jazz in lekki", { skipLLM: { filters } });

    expect(result.path).toBe("smart");
    expect(embed).toHaveBeenCalledTimes(1);
    expect((await counters()).map(([key]) => key)).not.toContain(`search:chip:${IP}`);
  });

  it("does not count or refuse a chip search with no free text", async () => {
    await seed({ area: "Lekki" });
    for (let i = 0; i < 60; i++) await hit(`search:chip:${IP}`, 60, 3600, NOW);

    expect((await chipSearch("")).path).toBe("smart");
    expect(await paid()).toEqual([[`search:chip:${IP}`, 60]]);
  });

  it("does not embed an empty free text", async () => {
    await seed({ area: "Lekki" });
    const embed = vi.spyOn(fakeProvider, "embed");

    const result = await search("x", { skipLLM: { filters: { ...filters, freeText: "" } } });

    expect(result.hits).toHaveLength(1);
    expect(embed).not.toHaveBeenCalled();
  });

  it("sanitises the given filters", async () => {
    const result = await search("x", {
      skipLLM: { filters: { ...filters, areas: ["Mars" as never], maxPriceKobo: -1 } },
    });

    expect(result.filters).toEqual({ ...filters, areas: [] });
  });

  it("falls back to keyword search with those filters when the embed fails", async () => {
    const event = await seed({ area: "Lekki" });
    await seed({ area: "Ikeja" });
    fakeLLM.failWith("unavailable");

    const result = await search("jazz", { skipLLM: { filters } });

    expect(result).toMatchObject({ path: "fallback", notice: NOTICE, filters });
    expect(result.hits.map((found) => found.id)).toEqual([event.id]);
  });
});

describe("logging", () => {
  it("logs path, latency and result ids", async () => {
    const event = await seed({ area: "Lekki" });
    respond([], { areas: ["Lekki"] });

    await search("Jazz in Lekki");
    await search("Jazz in Lekki");
    fakeLLM.failWith("timeout");
    await search("jazz again");

    const rows = await db.select().from(searchLogs).orderBy(searchLogs.createdAt);
    expect(rows.map((row) => [row.query, row.path, row.resultIds, row.ipHash])).toEqual([
      ["Jazz in Lekki", "smart", [event.id], IP],
      ["Jazz in Lekki", "smart", [event.id], IP],
      ["jazz again", "fallback", [event.id], IP],
    ]);
    expect(rows[0].parsed).toMatchObject({ areas: ["Lekki"] });
    for (const row of rows) expect(row.latencyMs).toBeGreaterThanOrEqual(0);
    // What answered each, and why keywords did: /insights times only the model's own answers.
    expect(rows.map((row) => [row.answerKind, row.fallbackReason, row.isEdit])).toEqual([
      ["model", null, false],
      ["cache", null, false],
      ["keyword", "timeout", false],
    ]);
  });

  it("marks a filter change as an edit", async () => {
    await seed();

    await search("jazz", { skipLLM: { filters: { areas: [], categories: [], freeOnly: false, freeText: "" } } });

    const [row] = await db.select().from(searchLogs);
    expect([row.answerKind, row.isEdit]).toEqual(["filters", true]);
  });

  it("still logs the older columns when the newer ones aren't migrated yet", async () => {
    await seed();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const insert = db.insert.bind(db);
    let first = true;
    vi.spyOn(db, "insert").mockImplementation(((table: Parameters<typeof db.insert>[0]) => {
      if (table === searchLogs && first) {
        first = false;
        throw new Error("insert failed", { cause: Object.assign(new Error("column missing"), { code: "42703" }) });
      }
      return insert(table);
    }) as typeof db.insert);

    await search("jazz");

    const [row] = await db.select().from(searchLogs);
    expect([row.query, row.answerKind]).toEqual(["jazz", null]);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("db:migrate"));
  });

  it("does not fail the search when logging fails", async () => {
    await seed();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const insert = db.insert.bind(db);
    vi.spyOn(db, "insert").mockImplementation(((table: Parameters<typeof db.insert>[0]) => {
      if (table === searchLogs) throw new Error("log table gone");
      return insert(table);
    }) as typeof db.insert);

    const result = await search("jazz");

    expect(result.hits).toHaveLength(1);
    expect(error).toHaveBeenCalled();
  });
});

describe("groundedReasons", () => {
  it("reasons naming unknown event ids are dropped", async () => {
    respond([
      { eventId: "a", reason: "Real." },
      { eventId: "ghost", reason: "Invented." },
    ]);

    expect(await groundedReasons("jazz", [asHit("a")])).toEqual(new Map([["a", "Real."]]));
  });

  it("truncates a reason over 90 characters", async () => {
    respond([
      { eventId: "a", reason: "x".repeat(90) },
      { eventId: "b", reason: "y".repeat(91) },
    ]);

    const reasons = await groundedReasons("jazz", [asHit("a"), asHit("b")]);

    expect(reasons.get("a")).toBe("x".repeat(90));
    expect(reasons.get("b")).toBe(`${"y".repeat(89)}…`);
  });

  it("sends only the listed fields of the top 5 hits", async () => {
    let sent = "";
    fakeLLM.respondWith(({ prompt }) => {
      sent = prompt;
      return { reasons: [{ eventId: "f", reason: "Sixth." }] };
    });

    const reasons = await groundedReasons("jazz", ["a", "b", "c", "d", "e", "f"].map(asHit));

    expect(reasons.size).toBe(0);
    expect(sent).toContain("Event e");
    expect(sent).not.toContain("Event f");
    expect(sent).toContain("₦7,500");
    expect(sent).toContain("19:00");
    expect(sent).not.toContain("slug");
  });

  it("returns an empty map on an LLM error", async () => {
    fakeLLM.failWith("timeout");
    expect(await groundedReasons("jazz", [asHit("a")])).toEqual(new Map());
  });

  it("does not call the model with no hits", async () => {
    await groundedReasons("jazz", []);
    expect(fakeLLM.calls).toBe(0);
  });
});
