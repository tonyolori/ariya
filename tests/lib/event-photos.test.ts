import { describe, expect, it } from "vitest";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { EventCard } from "@/components/EventCard";
import { EventHero } from "@/components/EventHero";
import { EventPhoto } from "@/components/EventPhoto";
import { CATEGORIES } from "@/lib/constants";
import { eventPhoto } from "@/lib/event-photos";

const seedEvents = async () =>
  (await import("../../seed/events.json")).default as { title: string; category: string }[];

describe("eventPhoto", () => {
  it("has photos for every category, and none for one it doesn't know", () => {
    for (const category of CATEGORIES) expect(eventPhoto("Any night", category), category).not.toBeNull();
    expect(eventPhoto("Any night", "knitting")).toBeNull();
  });

  it("gives a sandbox copy a different photo from its seed, for every seed title", async () => {
    for (const { title, category } of await seedEvents()) {
      expect(eventPhoto(title, category, { copy: true })!.src, title).not.toBe(eventPhoto(title, category)!.src);
    }
  });

  it("offers the CDN's widths for the browser to choose from", () => {
    const photo = eventPhoto("Jazz Quartet in the Courtyard", "music")!;
    expect(photo.src).toMatch(/^https:\/\/images\.unsplash\.com\/photo-[\w-]+\?.*w=960/);
    expect(photo.srcSet.split(", ")).toHaveLength(5);
  });
});

describe("an event's photo", () => {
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
  const photos = (html: string) => [...html.matchAll(/<img[^>]* src="([^"]+)"/g)].map((match) => match[1]);

  it("is the same in the list, on the event page, the order and the ticket", () => {
    for (const owned of [false, true]) {
      const listed = { ...event, ownedBySandbox: owned };
      const list = photos(renderToStaticMarkup(createElement(EventCard, { event: listed })));
      const page = photos(renderToStaticMarkup(createElement(EventHero, { event: listed, label: "Event" })));
      // The order and ticket pages draw it from their event's title, category and isDemo.
      const placed = photos(renderToStaticMarkup(createElement(EventPhoto, { ...event, copy: owned })));
      expect(list).toHaveLength(1);
      expect(page, `event page, copy ${owned}`).toEqual([list[0], list[0]]);
      expect(placed, `order and ticket, copy ${owned}`).toEqual(list);
    }
  });
});
