import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/server/db/client";
import { events, orders, sandboxes } from "@/server/db/schema";
import { fakeProvider } from "@/server/llm/fake";
import type { SearchFilters } from "@/server/search/filters";
import { hybridSearch, keywordSearch, visibleEventsWhere } from "@/server/search/retrieve";
import { makeEvent, makeTier, resetDb } from "../../helpers/db";

const NOW = new Date("2030-01-01T12:00:00+01:00");
const anon = { sandboxId: null };

const filters = (overrides: Partial<SearchFilters> = {}): SearchFilters => ({
  areas: [],
  categories: [],
  freeOnly: false,
  freeText: "",
  ...overrides,
});

const day = (n: number) => new Date(`2030-01-${String(n).padStart(2, "0")}T19:00:00+01:00`);

async function embed(text: string) {
  const [vector] = await fakeProvider.embed([text], "document");
  return vector;
}

type EventOverrides = NonNullable<Parameters<typeof makeEvent>[0]>;
type TierOverrides = NonNullable<Parameters<typeof makeTier>[1]>;

/** An event with its tiers (one default tier if none are given). */
async function seed(event: EventOverrides = {}, tiers: TierOverrides[] = [{}]) {
  const created = await makeEvent(event);
  const made = [];
  for (const tier of tiers) made.push(await makeTier(created.id, tier));
  return { ...created, tiers: made };
}

async function hold(
  event: { id: string; tiers: { id: string }[] },
  quantity: number,
  overrides: Partial<typeof orders.$inferInsert> = {},
) {
  await db.insert(orders).values({
    tierId: event.tiers[0].id,
    eventId: event.id,
    quantity,
    amountKobo: 0,
    buyerName: "Ada",
    buyerEmail: "ada@example.com",
    ipHash: "0".repeat(32),
    expiresAt: new Date(NOW.getTime() + 60_000),
    paymentReference: `ariya-${randomBytes(12).toString("hex")}`,
    ...overrides,
  });
}

async function titles(overrides: Partial<SearchFilters> = {}) {
  const hits = await keywordSearch(filters(overrides), anon, 10, NOW);
  return hits.map((hit) => hit.title);
}

beforeEach(resetDb);

describe("hard filters", () => {
  it("excludes out-of-area, over-price, past, draft and sold-out events", async () => {
    await seed({ title: "Match", area: "Lekki" });
    await seed({ title: "Elsewhere", area: "Ikeja" });
    await seed({ title: "Pricey", area: "Lekki" }, [{ priceKobo: 2_000_000 }]);
    await seed({ title: "Past", area: "Lekki", startsAt: new Date("2029-12-31T19:00:00+01:00") });
    await seed({ title: "Draft", area: "Lekki", status: "draft" });
    await seed({ title: "Sold out", area: "Lekki" }, [{ capacity: 5, sold: 5 }]);
    await seed({ title: "No tiers", area: "Lekki" }, []);

    expect(await titles({ areas: ["Lekki"], maxPriceKobo: 1_000_000 })).toEqual(["Match"]);
  });

  it("treats an event starting exactly now as past", async () => {
    await seed({ title: "Starting", startsAt: NOW });
    expect(await titles()).toEqual([]);
  });

  it("applies dateFrom inclusively and dateTo exclusively", async () => {
    for (const n of [3, 4, 5]) await seed({ title: `Day ${n}`, startsAt: day(n) });

    expect(await titles({ dateFrom: day(4) })).toEqual(["Day 4", "Day 5"]);
    expect(await titles({ dateTo: day(4) })).toEqual(["Day 3"]);
    expect(await titles({ dateFrom: day(4), dateTo: day(5) })).toEqual(["Day 4"]);
  });

  it("filters by category", async () => {
    await seed({ title: "Gig", category: "music" });
    await seed({ title: "Meetup", category: "tech" });
    await seed({ title: "Fair", category: "food" });

    const found = await titles({ categories: ["tech", "food"] });
    expect(found.sort()).toEqual(["Fair", "Meetup"]);
  });

  it("counts active holds against availability, but not expired or settled orders", async () => {
    const held = await seed({ title: "Held" }, [{ capacity: 3, sold: 1 }]);
    await hold(held, 2);
    const lapsed = await seed({ title: "Lapsed" }, [{ capacity: 2 }]);
    await hold(lapsed, 2, { expiresAt: NOW });
    const failed = await seed({ title: "Failed" }, [{ capacity: 2 }]);
    await hold(failed, 2, { status: "failed" });
    const partly = await seed({ title: "Partly held" }, [{ capacity: 3 }]);
    await hold(partly, 2);

    const found = await titles();
    expect(found.sort()).toEqual(["Failed", "Lapsed", "Partly held"]);
  });

  it("prices an event by its cheapest tier that still has tickets", async () => {
    await seed({ title: "Early bird gone" }, [
      { priceKobo: 100_000, capacity: 1, sold: 1 },
      { priceKobo: 900_000 },
      { priceKobo: 1_200_000 },
    ]);

    expect(await titles({ maxPriceKobo: 500_000 })).toEqual([]);
    const [hit] = await keywordSearch(filters({ maxPriceKobo: 900_000 }), anon, 10, NOW);
    expect(hit.minPriceKobo).toBe(900_000);
  });

  it("keeps only events with an available free tier when freeOnly", async () => {
    await seed({ title: "Free" }, [{ priceKobo: 0 }, { priceKobo: 500_000 }]);
    await seed({ title: "Paid" });
    await seed({ title: "Free gone" }, [
      { priceKobo: 0, capacity: 1, sold: 1 },
      { priceKobo: 500_000 },
    ]);

    expect(await titles({ freeOnly: true })).toEqual(["Free"]);
  });

  it("applies the same hard filters to ranked results", async () => {
    const embedding = await embed("jazz night");
    await seed({ title: "Jazz night", area: "Lekki", embedding });
    await seed({ title: "Jazz night away", area: "Ikeja", embedding });
    await seed({ title: "Jazz night draft", area: "Lekki", status: "draft", embedding });

    const hits = await hybridSearch(
      filters({ areas: ["Lekki"], freeText: "jazz night" }),
      embedding,
      anon,
      10,
      NOW,
    );
    expect(hits.map((hit) => hit.title)).toEqual(["Jazz night"]);
  });
});

describe("results", () => {
  it("returns the fields of an EventHit", async () => {
    const event = await seed({ title: "Gig", startsAt: day(4) });

    expect(await keywordSearch(filters(), anon, 10, NOW)).toEqual([
      {
        id: event.id,
        slug: event.slug,
        title: "Gig",
        venue: "Test Hall",
        area: "Yaba",
        startsAt: day(4),
        minPriceKobo: 750_000,
        category: "music",
        soldOut: false,
        ownedBySandbox: false,
      },
    ]);
  });

  it("returns at most `limit` events, soonest first", async () => {
    for (const n of [5, 3, 4]) await seed({ title: `Day ${n}`, startsAt: day(n) });

    const hits = await hybridSearch(filters(), null, anon, 2, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Day 3", "Day 4"]);
  });
});

describe("ranking", () => {
  const acousticText = "Acoustic Evening. Live acoustic music under the stars.";
  const taxText = "Tax Filing Clinic. Accountants answer questions about returns.";

  async function seedPair() {
    // The unrelated event is sooner, so date order alone would put it first.
    await seed({
      title: "Tax Filing Clinic",
      description: "Accountants answer questions about returns.",
      startsAt: day(3),
      embedding: await embed(taxText),
    });
    await seed({
      title: "Acoustic Evening",
      description: "Live acoustic music under the stars.",
      startsAt: day(4),
      embedding: await embed(acousticText),
    });
  }

  it('ranks the acoustic evening first for "chill live music"', async () => {
    await seedPair();
    const freeText = "chill live music";

    const hits = await hybridSearch(filters({ freeText }), await embed(freeText), anon, 10, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Acoustic Evening", "Tax Filing Clinic"]);
  });

  it("uses the vector rank alone when freeText is empty", async () => {
    await seedPair();

    const hits = await hybridSearch(filters(), await embed("live music"), anon, 10, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Acoustic Evening", "Tax Filing Clinic"]);
  });

  it("ranks an event found by both methods above one found by only one", async () => {
    const embedding = await embed("salsa");
    await seed({ title: "Vector only", startsAt: day(3), embedding });
    await seed({ title: "Salsa social", startsAt: day(4), embedding });

    const hits = await hybridSearch(filters({ freeText: "salsa" }), embedding, anon, 10, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Salsa social", "Vector only"]);
  });

  it("still finds a text match that has no embedding", async () => {
    await seed({ title: "Salsa social" });

    const query = await embed("salsa");
    const hits = await hybridSearch(filters({ freeText: "salsa" }), query, anon, 10, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Salsa social"]);
  });
});

describe("keywordSearch", () => {
  it("works with a null embedding", async () => {
    await seed({ title: "Open mic", description: "Comedy at the bar.", startsAt: day(3) });
    await seed({ title: "Night", description: "A comedy showcase.", startsAt: day(5) });
    await seed({ title: "Comedy Central", startsAt: day(6) });
    await seed({ title: "Yoga", startsAt: day(4) });

    // Title outranks description; equal matches go soonest first.
    expect(await titles({ freeText: "comedy" })).toEqual(["Comedy Central", "Open mic", "Night"]);
  });

  it("orders by date when freeText is only whitespace", async () => {
    await seed({ title: "Later", startsAt: day(5) });
    await seed({ title: "Sooner", startsAt: day(3) });

    expect(await titles({ freeText: "  " })).toEqual(["Sooner", "Later"]);
  });

  it("takes search syntax and quotes as plain input", async () => {
    await seed({ title: "Gig" });
    expect(await titles({ freeText: `'); DROP TABLE events; -- "unclosed & | !` })).toEqual([]);
    expect(await titles()).toEqual(["Gig"]);
  });
});

describe("sandbox visibility", () => {
  async function seedSandboxes() {
    const rows = await db
      .insert(sandboxes)
      .values([1, 2].map(() => ({ ipHash: "0".repeat(32), expiresAt: day(2) })))
      .returning();
    const [a, b] = rows.map((row) => ({ sandboxId: row.id }));
    const embedding = await embed("party");
    await seed({ title: "Public party", startsAt: day(3), embedding });
    await seed({ title: "A's party", startsAt: day(4), sandboxId: a.sandboxId, embedding });
    return { a, b };
  }

  it("shows sandbox events only to their sandbox", async () => {
    const { a, b } = await seedSandboxes();
    const query = await embed("party");
    const search = async (viewer: { sandboxId: string | null }) =>
      (await hybridSearch(filters({ freeText: "party" }), query, viewer, 10, NOW)).map(
        (hit) => [hit.title, hit.ownedBySandbox],
      );

    expect(await search(a)).toEqual([
      ["Public party", false],
      ["A's party", true],
    ]);
    expect(await search(b)).toEqual([["Public party", false]]);
    expect(await search(anon)).toEqual([["Public party", false]]);
  });

  it("hides another sandbox's events when ordering by date", async () => {
    const { b } = await seedSandboxes();

    const hits = await hybridSearch(filters(), null, b, 10, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Public party"]);
  });

  it("applies the same rule to browsing with visibleEventsWhere", async () => {
    const { a, b } = await seedSandboxes();
    const browse = async (viewer: { sandboxId: string | null }) =>
      (
        await db
          .select({ title: events.title })
          .from(events)
          .where(visibleEventsWhere(viewer, NOW))
          .orderBy(events.startsAt)
      ).map((row) => row.title);

    expect(await browse(a)).toEqual(["Public party", "A's party"]);
    expect(await browse(b)).toEqual(["Public party"]);
    expect(await browse(anon)).toEqual(["Public party"]);
  });

  it("treats a malformed sandbox id as anonymous", async () => {
    await seedSandboxes();

    const hits = await keywordSearch(filters(), { sandboxId: "not-a-uuid" }, 10, NOW);
    expect(hits.map((hit) => hit.title)).toEqual(["Public party"]);
  });
});
