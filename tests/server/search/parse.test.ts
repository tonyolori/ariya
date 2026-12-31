import { afterEach, describe, expect, it, vi } from "vitest";

import { AREAS, CATEGORIES } from "@/lib/constants";
import { fakeLLM, fakeProvider } from "@/server/llm/fake";
import { sanitizeFilters } from "@/server/search/filters";
import { parseQuery, parseQueryFallback } from "@/server/search/parse";

/** Wednesday 6 January 2027, 13:00 in Lagos. */
const NOW = new Date("2027-01-06T12:00:00Z");
/** Midnight at the start of a Lagos calendar day. */
const lagos = (day: string) => new Date(`${day}T00:00:00+01:00`);
const EMPTY = { areas: [], categories: [], freeOnly: false, freeText: "" };
const DAY_MS = 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  fakeLLM.reset();
});

describe("parseQuery", () => {
  const reply = (value: unknown) => fakeLLM.respondWith(() => value);

  it("maps fake LLM output", async () => {
    reply({
      when: { kind: "weekday", weekday: 5 },
      areas: ["Lekki"],
      maxPriceNaira: 10000,
      categories: ["music"],
      freeText: "chill live music",
    });

    await expect(parseQuery("chill live music friday lekki under 10k", NOW)).resolves.toEqual({
      dateFrom: lagos("2027-01-08"),
      dateTo: lagos("2027-01-09"),
      areas: ["Lekki"],
      maxPriceKobo: 1_000_000,
      categories: ["music"],
      freeOnly: false,
      freeText: "chill live music",
    });
  });

  it("finds no filters in an empty reply and keeps the trimmed text", async () => {
    await expect(parseQuery("  something fun  ", NOW)).resolves.toEqual({
      ...EMPTY,
      freeText: "something fun",
    });
  });

  it("keeps an empty freeText the model chose", async () => {
    reply({ areas: ["Yaba"], freeText: "" });

    await expect(parseQuery("events in yaba", NOW)).resolves.toMatchObject({ freeText: "" });
  });

  it("sanitizes domain-invalid LLM output", async () => {
    reply({
      when: { kind: "range", from: "2027-02-10", to: "2027-02-01" },
      areas: ["Lekki", "Abuja"],
      categories: ["music", "politics"],
      maxPriceNaira: -5,
    });

    await expect(parseQuery("x", NOW)).resolves.toEqual({
      ...EMPTY,
      dateFrom: lagos("2027-02-01"),
      dateTo: lagos("2027-02-11"),
      areas: ["Lekki"],
      categories: ["music"],
      freeText: "x",
    });
  });

  it.each([
    ["an unknown kind", { kind: "someday" }],
    ["a weekday kind with no day", { kind: "weekday" }],
    ["a weekday out of range", { kind: "weekday", weekday: 9 }],
    ["dates that do not exist", { kind: "range", from: "2027-02-30", to: "soon" }],
  ])("sets no dates for %s", async (_name, when) => {
    reply({ when });

    await expect(parseQuery("x", NOW)).resolves.toEqual({ ...EMPTY, freeText: "x" });
  });

  it.each([
    ["today", NOW, lagos("2027-01-07")],
    ["tonight", new Date("2027-01-06T17:00:00Z"), lagos("2027-01-07")],
    ["tomorrow", lagos("2027-01-07"), lagos("2027-01-08")],
    ["this_weekend", new Date("2027-01-08T17:00:00Z"), new Date("2027-01-10T22:59:59.999Z")],
    ["next_weekend", new Date("2027-01-15T17:00:00Z"), new Date("2027-01-17T22:59:59.999Z")],
  ])("resolves %s in Lagos time", async (kind, dateFrom, dateTo) => {
    reply({ when: { kind } });

    await expect(parseQuery("x", NOW)).resolves.toMatchObject({ dateFrom, dateTo });
  });

  it("reads the model's next flag as the following week's day", async () => {
    reply({ when: { kind: "weekday", weekday: 5, next: true } });
    await expect(parseQuery("x", NOW)).resolves.toMatchObject({
      dateFrom: lagos("2027-01-15"),
      dateTo: lagos("2027-01-16"),
    });
    reply({ when: { kind: "weekday", weekday: 5 } });
    await expect(parseQuery("x", NOW)).resolves.toMatchObject({ dateFrom: lagos("2027-01-08") });
  });

  it("tells the model the Lagos date and the lists, and gives it a matching schema", async () => {
    const generate = vi.spyOn(fakeProvider, "generateJson");
    // 23:30 UTC on Wednesday is already Thursday in Lagos.
    await parseQuery("jazz", new Date("2027-01-06T23:30:00Z"));

    const [{ system, prompt, schema, jsonSchema }] = generate.mock.calls[0];
    expect(prompt).toBe("jazz");
    expect(system).toContain("Thursday, 2027-01-07");
    expect(system).toContain(AREAS.join(", "));
    expect(system).toContain(CATEGORIES.join(", "));
    expect(system).toContain("Naira");

    const full = {
      when: { kind: "range", weekday: 1, next: false, from: "2027-01-01", to: "2027-01-02" },
      areas: [],
      categories: [],
      maxPriceNaira: 1,
      freeOnly: true,
      freeText: "",
    };
    expect(schema.parse(full)).toEqual(full);
    expect(jsonSchema).toMatchObject({
      properties: {
        areas: { items: { enum: [...AREAS] } },
        categories: { items: { enum: [...CATEGORIES] } },
      },
    });
    const { properties } = jsonSchema as {
      properties: Record<string, { properties?: object }>;
    };
    expect(Object.keys(properties)).toEqual(Object.keys(full));
    expect(Object.keys(properties.when.properties!)).toEqual(Object.keys(full.when));
    expect(JSON.stringify(jsonSchema)).not.toMatch(/"(default|pattern)"/);
  });

  it("lets LLM errors through", async () => {
    fakeLLM.failWith("rate_limited");

    await expect(parseQuery("x", NOW)).rejects.toMatchObject({ kind: "rate_limited" });
  });

  it("gives up after 4000ms", async () => {
    vi.useFakeTimers();
    vi.spyOn(fakeProvider, "generateJson").mockReturnValue(new Promise(() => {}));
    const result = parseQuery("x", NOW).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(4000);

    await expect(result).resolves.toMatchObject({ kind: "timeout" });
  });
});

describe("sanitizeFilters", () => {
  const later = (days: number) => new Date(NOW.getTime() + days * DAY_MS);

  it.each([null, "nonsense", {}])("returns empty filters for %j", (raw) => {
    expect(sanitizeFilters(raw, NOW)).toStrictEqual(EMPTY);
  });

  it("swaps reversed dates", () => {
    expect(sanitizeFilters({ dateFrom: later(9), dateTo: later(2) }, NOW)).toMatchObject({
      dateFrom: later(2),
      dateTo: later(9),
    });
  });

  it("clamps dates to the next 120 days", () => {
    expect(sanitizeFilters({ dateFrom: later(-3), dateTo: later(400) }, NOW)).toMatchObject({
      dateFrom: NOW,
      dateTo: later(120),
    });
  });

  it.each([
    ["all past", { dateFrom: later(-9), dateTo: later(-2) }],
    ["all too far ahead", { dateFrom: later(200), dateTo: later(201) }],
    ["not dates", { dateFrom: new Date("nope"), dateTo: "2027-01-09" }],
  ])("drops dates that are %s", (_name, raw) => {
    expect(sanitizeFilters(raw, NOW)).toStrictEqual(EMPTY);
  });

  it.each([-1, Number.NaN, Infinity, "500"])("drops a price of %s", (maxPriceKobo) => {
    expect(sanitizeFilters({ maxPriceKobo }, NOW)).toStrictEqual(EMPTY);
  });

  it("drops a price too big for the price column", () => {
    expect(sanitizeFilters({ maxPriceKobo: 2_147_483_647 }, NOW).maxPriceKobo).toBe(2_147_483_647);
    expect(sanitizeFilters({ maxPriceKobo: 2_147_483_648 }, NOW)).toStrictEqual(EMPTY);
  });

  it("rounds part of a kobo down", () => {
    expect(sanitizeFilters({ maxPriceKobo: 100.9 }, NOW).maxPriceKobo).toBe(100);
  });

  it("removes repeated and unknown list entries", () => {
    expect(
      sanitizeFilters({ areas: ["Yaba", "Yaba", 3], categories: "music" }, NOW),
    ).toStrictEqual({ ...EMPTY, areas: ["Yaba"] });
  });
});

describe("parseQueryFallback", () => {
  it('parses "comedy in yaba this weekend under 5k"', () => {
    expect(parseQueryFallback("comedy in yaba this weekend under 5k", NOW)).toEqual({
      dateFrom: new Date("2027-01-08T17:00:00Z"),
      dateTo: new Date("2027-01-10T22:59:59.999Z"),
      areas: ["Yaba"],
      maxPriceKobo: 500_000,
      categories: ["comedy"],
      freeOnly: false,
      freeText: "",
    });
  });

  it('parses "free tech events tomorrow"', () => {
    expect(parseQueryFallback("free tech events tomorrow", NOW)).toEqual({
      dateFrom: lagos("2027-01-07"),
      dateTo: lagos("2027-01-08"),
      areas: [],
      categories: ["tech"],
      freeOnly: true,
      freeText: "events",
    });
  });

  it.each(["VI", "victoria  island", "Victoria Island"])("knows %s", (name) => {
    expect(parseQueryFallback(`brunch in ${name}`, NOW)).toMatchObject({
      areas: ["Victoria Island"],
      freeText: "brunch",
    });
  });

  it("matches whole words only", () => {
    const text = "vibrant artisan freedom fridays in yabatech";

    expect(parseQueryFallback(text, NOW)).toEqual({ ...EMPTY, freeText: text });
  });

  it.each([
    ["under ₦7,500", 750_000],
    ["below N2000", 200_000],
    ["less than 1.5K", 150_000],
  ])('reads "%s" as a price', (text, maxPriceKobo) => {
    expect(parseQueryFallback(text, NOW)).toMatchObject({ maxPriceKobo, freeText: "" });
  });

  it("does not read a distance as a price", () => {
    expect(parseQueryFallback("run under 5km", NOW).maxPriceKobo).toBeUndefined();
  });

  it.each([
    "run under 5 km",
    "kids under 12",
    "under 200 people",
    "under 120 minutes",
    "below 150m",
    "less than 100 miles",
    "under 100 mi",
    "under 300 hours",
    "under 300 hrs",
    "under 150 mins",
    "under 150 years",
    "under 150 yrs",
    "under 150 yo",
    "under 1,000 guests",
    "under 5k people",
  ])('does not read "%s" as a price', (text) => {
    expect(parseQueryFallback(text, NOW)).toMatchObject({ freeText: text });
    expect(parseQueryFallback(text, NOW).maxPriceKobo).toBeUndefined();
  });

  it.each([
    ["under 5k", 500_000],
    ["under ₦50", 5_000],
    ["under N50", 5_000],
    ["under 100", 10_000],
  ])('still reads "%s" as a price', (text, maxPriceKobo) => {
    expect(parseQueryFallback(text, NOW).maxPriceKobo).toBe(maxPriceKobo);
  });

  it("finds the price after a number that is not one", () => {
    expect(parseQueryFallback("kids under 12 under 5k", NOW)).toMatchObject({
      maxPriceKobo: 500_000,
      freeText: "kids under 12",
    });
  });

  it("drops a price too big to search with", () => {
    expect(parseQueryFallback("under 100000000", NOW).maxPriceKobo).toBeUndefined();
  });

  it.each([
    ["Friday", "2027-01-08"],
    ["on Sunday", "2027-01-10"],
    ["this Monday", "2027-01-11"],
    // Asked on Wednesday the 6th: the Friday of the following week.
    ["next friday", "2027-01-15"],
    ["next Monday", "2027-01-11"],
  ])('reads "%s" as a day', (text, day) => {
    const result = parseQueryFallback(`jazz ${text}`, NOW);

    expect(result.freeText).toBe("jazz");
    expect(result.dateTo).toEqual(new Date(lagos(day).getTime() + DAY_MS));
  });

  it.each(["tonight", "today", "next weekend"])('reads "%s"', (text) => {
    const result = parseQueryFallback(`jazz ${text}`, NOW);

    expect(result.freeText).toBe("jazz");
    expect(result.dateFrom).toBeInstanceOf(Date);
  });
});
