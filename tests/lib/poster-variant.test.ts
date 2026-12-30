import { describe, expect, it } from "vitest";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { EventCard } from "@/components/EventCard";
import { EventHero } from "@/components/EventHero";
import { PosterCover, PosterHero } from "@/components/PosterArt";
import * as variants from "@/lib/poster-variant";

const { posterVariant } = variants;

const seedEvents = async () =>
  (await import("../../seed/events.json")).default as { title: string; category: string }[];

describe("posterVariant", () => {
  it("draws the same poster for the same event every time", () => {
    expect(posterVariant("Jazz Quartet in the Courtyard")).toEqual(posterVariant("Jazz Quartet in the Courtyard"));
  });

  it("gives a sandbox copy a different ground and motif from its seed, for every seed title", async () => {
    for (const { title } of await seedEvents()) {
      const seed = posterVariant(title);
      const copy = posterVariant(title, { copy: true });
      expect(copy.ground, title).not.toBe(seed.ground);
      expect(copy.variant, title).not.toBe(seed.variant);
    }
  });

  it("uses all three motifs and all three grounds within each category of the seed", async () => {
    const seen = new Map<string, { grounds: Set<number>; variants: Set<number> }>();
    for (const { title, category } of await seedEvents()) {
      const { ground, variant } = posterVariant(title);
      const entry = seen.get(category) ?? { grounds: new Set(), variants: new Set() };
      entry.grounds.add(ground);
      entry.variants.add(variant);
      seen.set(category, entry);
    }
    for (const [category, { grounds, variants }] of seen) {
      expect([...grounds].sort(), category).toEqual([0, 1, 2]);
      expect([...variants].sort(), category).toEqual([0, 1, 2]);
    }
  });
});

describe("an event's cover", () => {
  const event = {
    slug: "lagos-in-black-and-white",
    title: "Lagos in Black and White",
    category: "art",
    area: "Yaba",
    venue: "Yaba Art House",
    startsAt: new Date("2027-01-02T19:00:00Z"),
    minPriceKobo: 500_000,
    soldOut: false,
    fewLeft: false,
  };
  /** Each <svg class="poster ..."> in some markup, with its class left off. */
  const posters = (html: string) =>
    [...html.matchAll(/<svg[^>]*class="poster[^"]*"([^>]*)>([\s\S]*?)<\/svg>/g)].map((m) => m[1] + m[2]);
  const covers = (owned: boolean) => {
    const listed = { ...event, ownedBySandbox: owned };
    // The order and ticket pages draw it from their event as title, category and isDemo.
    const placed = { title: event.title, category: event.category, isDemo: owned };
    return {
      list: posters(renderToStaticMarkup(createElement(EventCard, { event: listed })))[0],
      // The hero's narrow-screen cover follows its wide poster.
      event: posters(renderToStaticMarkup(createElement(EventHero, { event: listed, label: "Event" })))[1],
      order: posters(renderToStaticMarkup(createElement(PosterCover, { ...placed, copy: placed.isDemo })))[0],
      ticket: posters(renderToStaticMarkup(createElement(PosterCover, { ...placed, copy: placed.isDemo })))[0],
    };
  };

  it("is the same in the list, on the event page, the order and the ticket", () => {
    for (const owned of [false, true]) {
      const { list, event: page, order, ticket } = covers(owned);
      expect(list).toBeTruthy();
      expect(page, `event page, copy ${owned}`).toBe(list);
      expect(order, `order, copy ${owned}`).toBe(list);
      expect(ticket, `ticket, copy ${owned}`).toBe(list);
    }
  });

  it("depends on nothing but the event: a list has no say in it", () => {
    expect(Object.keys(variants).sort()).toEqual(["posterVariant"]);
  });

  it("gives a sandbox copy its own cover and its own hero poster", () => {
    expect(covers(true).list).not.toBe(covers(false).list);
    const hero = (copy: boolean) =>
      renderToStaticMarkup(createElement(PosterHero, { title: event.title, category: event.category, area: event.area, copy }));
    expect(hero(true)).not.toBe(hero(false));
  });
});
