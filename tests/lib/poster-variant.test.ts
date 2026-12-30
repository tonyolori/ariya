import { describe, expect, it } from "vitest";

import { posterVariant, spreadVariants } from "@/lib/poster-variant";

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

describe("spreadVariants", () => {
  const same = (a: { ground: number; variant: number }, b: { ground: number; variant: number }) =>
    a.ground === b.ground && a.variant === b.variant;

  it("keeps an event's own poster when nothing near it looks the same", () => {
    const events = [
      { title: "Jazz Quartet in the Courtyard", category: "music" },
      { title: "Ship It: Backend Engineers' Meetup", category: "tech" },
    ];
    expect(spreadVariants(events)).toEqual(events.map((e) => posterVariant(e.title)));
  });

  it("never repeats a cover within three places of the same category, across the seed", async () => {
    const events = await seedEvents();
    const looks = spreadVariants(events);
    events.forEach((event, index) => {
      for (let back = 1; back <= 3 && index - back >= 0; back++) {
        if (events[index - back].category !== event.category) continue;
        expect(same(looks[index], looks[index - back]), `${event.title} after ${events[index - back].title}`).toBe(false);
      }
    });
  });

  it("does not move a sandbox copy onto its seed's cover when they sit side by side", async () => {
    const [seed] = await seedEvents();
    const looks = spreadVariants([
      { ...seed, copy: true },
      { ...seed, copy: false },
    ]);
    expect(same(looks[0], looks[1])).toBe(false);
  });
});
