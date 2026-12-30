import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { slugify } from "@/lib/slug";
import { SeedFile } from "@/server/seed-schema";
import { EvalLine, readEvalLines } from "../../scripts/eval";
import { schedule } from "../../scripts/seed";

const seed = SeedFile.parse(JSON.parse(readFileSync("seed/events.json", "utf8")));
const bySlug = new Map(seed.map((event) => [slugify(event.title), event]));
const raw = readFileSync("evals/search.jsonl", "utf8").split("\n").filter(Boolean);

/** The cheapest tier with tickets left once the seed is loaded, as search sees it. */
const cheapestOnSale = (tiers: (typeof seed)[number]["tiers"]) => {
  const prices = tiers.filter((t) => t.baselineSold < t.capacity).map((t) => t.priceKobo);
  return prices.length ? Math.min(...prices) : undefined;
};

describe("evals/search.jsonl", () => {
  it("every eval line parses and references existing seed slugs", () => {
    expect(raw).toHaveLength(40);
    for (const [index, text] of raw.entries()) {
      const parsed = EvalLine.safeParse(JSON.parse(text));
      expect(parsed.success, `line ${index + 1}: ${parsed.error?.message}`).toBe(true);
      for (const slug of parsed.data!.relevantSlugs) {
        expect(bySlug.has(slug), `line ${index + 1}: no seed event ${slug}`).toBe(true);
      }
    }
  });

  it("has unique ids", () => {
    const ids = readEvalLines().map((line) => line.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("only calls an event relevant if it passes the line's expected filters", () => {
    for (const { id, now, expect: wanted, relevantSlugs } of readEvalLines()) {
      for (const slug of relevantSlugs) {
        const event = bySlug.get(slug)!;
        const { startsAt } = schedule(event, new Date(now));
        const price = cheapestOnSale(event.tiers);
        const where = `${id}: ${slug}`;

        expect(price, `${where} is sold out`).toBeDefined();
        expect(startsAt > new Date(now), `${where} has started`).toBe(true);
        if (wanted.areas?.length) expect(wanted.areas, where).toContain(event.area);
        if (wanted.categories?.length) expect(wanted.categories, where).toContain(event.category);
        if (wanted.maxPriceKobo !== undefined) {
          expect(price!, where).toBeLessThanOrEqual(wanted.maxPriceKobo);
        }
        if (wanted.freeOnly) expect(price, where).toBe(0);
        if (wanted.when) {
          expect(startsAt >= new Date(wanted.when.from), `${where} is too early`).toBe(true);
          expect(startsAt < new Date(wanted.when.to), `${where} is too late`).toBe(true);
        }
      }
    }
  });
});
