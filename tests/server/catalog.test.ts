import { beforeEach, describe, expect, it } from "vitest";

import { ipHash } from "@/lib/hash";
import { eventBySlug, featuredEvent, tierVisibleTo, upcomingEvents } from "@/server/catalog";
import { placeHold } from "@/server/inventory";

import { makeEvent, makeTier, resetDb } from "../helpers/db";
import { makeSandbox } from "../helpers/sandbox";

const NOW = new Date("2030-01-01T12:00:00Z");
const at = (iso: string) => new Date(iso);
const PUBLIC = { sandboxId: null };

beforeEach(resetDb);

describe("upcomingEvents", () => {
  it("lists visible upcoming events soonest first, with the cheapest price left", async () => {
    const later = await makeEvent({ title: "Later", startsAt: at("2030-01-09T19:00:00Z") });
    await makeTier(later.id, { priceKobo: 500_000 });
    const sooner = await makeEvent({ title: "Sooner", startsAt: at("2030-01-03T19:00:00Z") });
    await makeTier(sooner.id, { priceKobo: 900_000, capacity: 1, sold: 1 });
    await makeTier(sooner.id, { name: "VIP", priceKobo: 2_000_000 });
    const past = await makeEvent({ title: "Past", startsAt: at("2029-12-31T19:00:00Z") });
    await makeTier(past.id);
    const draft = await makeEvent({ title: "Draft", status: "draft" });
    await makeTier(draft.id);

    const found = await upcomingEvents(PUBLIC, {}, NOW);

    expect(found.map((event) => [event.title, event.minPriceKobo, event.soldOut])).toEqual([
      ["Sooner", 2_000_000, false],
      ["Later", 500_000, false],
    ]);
    expect(found[0]).toMatchObject({ slug: sooner.slug, venue: "Test Hall", area: "Yaba" });
  });

  it("marks an event with nothing left as sold out", async () => {
    const event = await makeEvent();
    await makeTier(event.id, { capacity: 2, sold: 2 });

    const [found] = await upcomingEvents(PUBLIC, {}, NOW);

    expect(found).toMatchObject({ soldOut: true, minPriceKobo: null });
  });

  it("filters by area and category", async () => {
    await makeEvent({ title: "Lekki music", area: "Lekki", category: "music" });
    await makeEvent({ title: "Lekki comedy", area: "Lekki", category: "comedy" });
    await makeEvent({ title: "Yaba music", area: "Yaba", category: "music" });

    const titles = async (filters: Parameters<typeof upcomingEvents>[1]) =>
      (await upcomingEvents(PUBLIC, filters, NOW)).map((event) => event.title).sort();

    expect(await titles({ area: "Lekki" })).toEqual(["Lekki comedy", "Lekki music"]);
    expect(await titles({ category: "music" })).toEqual(["Lekki music", "Yaba music"]);
    expect(await titles({ area: "Lekki", category: "music" })).toEqual(["Lekki music"]);
  });

  it("filters by start time, the end of the range left out", async () => {
    await makeEvent({ title: "Friday", startsAt: at("2030-01-04T19:00:00Z") });
    await makeEvent({ title: "Midnight", startsAt: at("2030-01-04T23:00:00Z") });
    await makeEvent({ title: "Saturday", startsAt: at("2030-01-05T19:00:00Z") });

    const found = await upcomingEvents(
      PUBLIC,
      { from: at("2030-01-03T23:00:00Z"), to: at("2030-01-04T23:00:00Z") },
      NOW,
    );

    expect(found.map((event) => event.title)).toEqual(["Friday"]);
  });

  it("shows a sandbox's events to that sandbox alone, marked as its own", async () => {
    const mine = await makeSandbox();
    const theirs = await makeSandbox();
    await makeEvent({ title: "Public" });
    await makeEvent({ title: "Mine", sandboxId: mine.sandboxId, organizerId: mine.organizerId });
    await makeEvent({ title: "Theirs", sandboxId: theirs.sandboxId, organizerId: theirs.organizerId });

    const seen = async (sandboxId: string | null) =>
      (await upcomingEvents({ sandboxId }, {}, NOW))
        .map((event) => [event.title, event.ownedBySandbox])
        .sort();

    expect(await seen(null)).toEqual([["Public", false]]);
    expect(await seen(mine.sandboxId)).toEqual([
      ["Mine", true],
      ["Public", false],
    ]);
  });
});

describe("eventBySlug", () => {
  it("returns the event with each tier and what is left of it, cheapest first", async () => {
    const event = await makeEvent({ tags: ["jazz"] });
    const vip = await makeTier(event.id, { name: "VIP", priceKobo: 2_000_000, capacity: 10 });
    const regular = await makeTier(event.id, { priceKobo: 500_000, capacity: 50, sold: 20 });
    const hold = await placeHold({
      tierId: regular.id,
      quantity: 3,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: ipHash("10.0.0.1"),
      now: NOW,
    });
    expect(hold.ok).toBe(true);

    const found = await eventBySlug(event.slug, PUBLIC, NOW);

    expect(found).toMatchObject({ id: event.id, title: event.title, tags: ["jazz"], ownedBySandbox: false });
    expect(found!.tiers).toEqual([
      { id: regular.id, name: "Regular", priceKobo: 500_000, capacity: 50, remaining: 27 },
      { id: vip.id, name: "VIP", priceKobo: 2_000_000, capacity: 10, remaining: 10 },
    ]);
  });

  it("finds nothing the viewer may not see", async () => {
    const sandbox = await makeSandbox();
    const hidden = await makeEvent({ sandboxId: sandbox.sandboxId, organizerId: sandbox.organizerId });
    const draft = await makeEvent({ status: "draft" });
    const past = await makeEvent({ startsAt: at("2029-12-31T19:00:00Z") });

    expect(await eventBySlug(hidden.slug, PUBLIC, NOW)).toBeNull();
    expect(await eventBySlug(hidden.slug, { sandboxId: sandbox.sandboxId }, NOW)).toMatchObject({
      ownedBySandbox: true,
    });
    expect(await eventBySlug(draft.slug, PUBLIC, NOW)).toBeNull();
    expect(await eventBySlug(past.slug, PUBLIC, NOW)).toBeNull();
    expect(await eventBySlug("no-such-event", PUBLIC, NOW)).toBeNull();
  });
});

describe("tierVisibleTo", () => {
  it("is true only for a tier of an event the viewer may see", async () => {
    const sandbox = await makeSandbox();
    const open = await makeTier((await makeEvent()).id);
    const hidden = await makeTier(
      (await makeEvent({ sandboxId: sandbox.sandboxId, organizerId: sandbox.organizerId })).id,
    );

    expect(await tierVisibleTo(open.id, PUBLIC, NOW)).toBe(true);
    expect(await tierVisibleTo(hidden.id, PUBLIC, NOW)).toBe(false);
    expect(await tierVisibleTo(hidden.id, { sandboxId: sandbox.sandboxId }, NOW)).toBe(true);
    expect(await tierVisibleTo("not-a-uuid", PUBLIC, NOW)).toBe(false);
    expect(await tierVisibleTo("00000000-0000-4000-8000-000000000000", PUBLIC, NOW)).toBe(false);
  });
});

describe("fewLeft", () => {
  it("is true only while under a tenth of the event's tickets are left", async () => {
    const few = await makeEvent({ title: "Few" });
    await makeTier(few.id, { capacity: 100, sold: 95 });
    await makeTier(few.id, { name: "VIP", capacity: 20, sold: 20 });
    const plenty = await makeEvent({ title: "Plenty" });
    await makeTier(plenty.id, { capacity: 100, sold: 50 });
    const gone = await makeEvent({ title: "Gone" });
    await makeTier(gone.id, { capacity: 10, sold: 10 });

    const found = await upcomingEvents(PUBLIC, {}, NOW);

    expect(Object.fromEntries(found.map((event) => [event.title, event.fewLeft]))).toEqual({
      Few: true,
      Plenty: false,
      Gone: false,
    });
    expect(await eventBySlug(few.slug, PUBLIC, NOW)).toMatchObject({ fewLeft: true });
  });

  it("counts active holds as gone", async () => {
    const event = await makeEvent();
    const tier = await makeTier(event.id, { capacity: 20, sold: 10 });
    const hold = await placeHold({
      tierId: tier.id,
      quantity: 9,
      buyerName: "Ada",
      buyerEmail: "ada@example.com",
      ipHash: ipHash("10.0.0.2"),
      now: NOW,
    });
    expect(hold.ok).toBe(true);

    expect(await eventBySlug(event.slug, PUBLIC, NOW)).toMatchObject({ fewLeft: true });
  });
});

describe("featuredEvent", () => {
  const soon = (day: number) => at(`2030-01-0${day}T19:00:00Z`);

  it("picks the best-selling event of the next 7 days, the sooner one on a tie", async () => {
    const quiet = await makeEvent({ title: "Quiet", startsAt: soon(2) });
    await makeTier(quiet.id, { capacity: 100, sold: 10 });
    const busy = await makeEvent({ title: "Busy", startsAt: soon(5) });
    await makeTier(busy.id, { capacity: 100, sold: 70 });
    const tiedLater = await makeEvent({ title: "Tied later", startsAt: soon(6) });
    await makeTier(tiedLater.id, { capacity: 10, sold: 7 });
    const farAway = await makeEvent({ title: "Far away", startsAt: at("2030-01-20T19:00:00Z") });
    await makeTier(farAway.id, { capacity: 100, sold: 99 });
    const soldOut = await makeEvent({ title: "Sold out", startsAt: soon(3) });
    await makeTier(soldOut.id, { capacity: 100, sold: 100 });

    expect(await featuredEvent(PUBLIC, NOW)).toMatchObject({ title: "Busy", minPriceKobo: 750_000 });
  });

  it("falls back to the soonest event with tickets when the week is empty", async () => {
    const later = await makeEvent({ title: "Later", startsAt: at("2030-02-20T19:00:00Z") });
    await makeTier(later.id, { capacity: 100, sold: 90 });
    const next = await makeEvent({ title: "Next", startsAt: at("2030-02-01T19:00:00Z") });
    await makeTier(next.id, { capacity: 100, sold: 1 });

    expect(await featuredEvent(PUBLIC, NOW)).toMatchObject({ title: "Next" });
  });

  it("only features what the viewer may see, and nothing when there is nothing", async () => {
    expect(await featuredEvent(PUBLIC, NOW)).toBeNull();

    const sandbox = await makeSandbox();
    const hidden = await makeEvent({
      title: "Hidden",
      startsAt: soon(2),
      sandboxId: sandbox.sandboxId,
      organizerId: sandbox.organizerId,
    });
    await makeTier(hidden.id, { capacity: 100, sold: 90 });
    const open = await makeEvent({ title: "Open", startsAt: soon(3) });
    await makeTier(open.id, { capacity: 100, sold: 5 });

    expect(await featuredEvent(PUBLIC, NOW)).toMatchObject({ title: "Open" });
    expect(await featuredEvent({ sandboxId: sandbox.sandboxId }, NOW)).toMatchObject({
      title: "Hidden",
      ownedBySandbox: true,
    });
  });
});
