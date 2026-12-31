import { describe, expect, it } from "vitest";

import {
  lineSpacingMs,
  recallAt5,
  reciprocalRank,
  runFailure,
  scoreParse,
} from "../../scripts/eval";

const none = { areas: [], categories: [], freeOnly: false, freeText: "" };

describe("eval metrics", () => {
  it("scores only the fields a line expects", () => {
    const from = "2027-01-07T23:00:00.000Z";
    const to = "2027-01-08T23:00:00.000Z";
    expect(
      scoreParse(
        { areas: ["Lekki", "Yaba"], categories: [], maxPriceKobo: 1_000_000, when: { from, to } },
        {
          ...none,
          areas: ["Yaba", "Lekki"],
          categories: ["music"],
          dateFrom: new Date(from),
          dateTo: new Date(to),
        },
      ),
    ).toEqual({ areas: true, categories: false, maxPriceKobo: false, when: true });
    expect(scoreParse({ freeOnly: false }, none)).toEqual({ freeOnly: true });
    expect(scoreParse({ when: { from, to } }, { ...none, dateFrom: new Date(from) })).toEqual({
      when: false,
    });
  });

  it("recall@5 is the share of relevant events in the top five, at most five needed", () => {
    expect(recallAt5(["a", "b"], ["x", "a", "y", "z", "w", "b"])).toBe(0.5);
    expect(recallAt5(["a", "b", "c", "d", "e", "f"], ["a", "b", "c", "d", "e"])).toBe(1);
    expect(recallAt5(["a"], [])).toBe(0);
  });

  it("reciprocal rank is one over the place of the first relevant event", () => {
    expect(reciprocalRank(["b", "c"], ["a", "c", "b"])).toBe(0.5);
    expect(reciprocalRank(["a"], ["a"])).toBe(1);
    expect(reciprocalRank(["a"], ["b", "c"])).toBe(0);
  });
});

describe("eval pacing and failure", () => {
  it("spaces lines of three calls 20 s apart to stay at 9 calls a minute", () => {
    expect(lineSpacingMs(3, 9)).toBe(20_000);
  });

  it("fails a real-model run with any fallback, and names what to check", () => {
    expect(runFailure("gemini", 0, 40)).toBeNull();
    expect(runFailure("fake", 5, 40)).toBeNull();
    expect(runFailure("gemini", 2, 40)).toMatch(/2 of 40 queries fell back.*LLM_DAILY_CAP/);
  });
});
