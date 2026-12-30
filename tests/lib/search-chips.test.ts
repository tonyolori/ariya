import { describe, expect, it } from "vitest";

import { chipsFor, withoutChip, type WireFilters } from "@/lib/search-chips";

const base: WireFilters = {
  areas: [],
  categories: [],
  freeOnly: false,
  freeText: "chill live music",
};

// Friday 2 January 2032, 00:00 to Saturday 00:00, Lagos time.
const friday = { dateFrom: "2032-01-01T23:00:00.000Z", dateTo: "2032-01-02T23:00:00.000Z" };

describe("chipsFor", () => {
  it("has no chips when nothing but free text was read", () => {
    expect(chipsFor(base)).toEqual([]);
  });

  it("makes one chip per area, category, the date range, the price and free-only", () => {
    const chips = chipsFor({
      ...base,
      ...friday,
      areas: ["Lekki", "Victoria Island"],
      categories: ["music"],
      maxPriceKobo: 1_000_000,
      freeOnly: true,
    });

    expect(chips).toEqual([
      { id: "area:Lekki", label: "Lekki" },
      { id: "area:Victoria Island", label: "Victoria Island" },
      { id: "date", label: "Fri 2 Jan" },
      { id: "price", label: "Up to ₦10,000" },
      { id: "category:music", label: "Music" },
      { id: "free", label: "Free only" },
    ]);
  });

  it("labels a range of several Lagos days by its first and last day", () => {
    const weekend = { dateFrom: "2032-01-02T17:00:00.000Z", dateTo: "2032-01-04T22:59:59.999Z" };
    expect(chipsFor({ ...base, ...weekend })).toEqual([{ id: "date", label: "Fri 2 Jan – Sun 4 Jan" }]);
  });

  it("labels an open-ended range", () => {
    expect(chipsFor({ ...base, dateFrom: friday.dateFrom })[0].label).toBe("From Fri 2 Jan");
    expect(chipsFor({ ...base, dateTo: friday.dateTo })[0].label).toBe("Until Fri 2 Jan");
  });

  it("calls a price cap of zero free", () => {
    expect(chipsFor({ ...base, maxPriceKobo: 0 })).toEqual([{ id: "price", label: "Free" }]);
  });
});

describe("withoutChip", () => {
  const all: WireFilters = {
    ...base,
    ...friday,
    areas: ["Lekki", "Ikoyi"],
    categories: ["music", "nightlife"],
    maxPriceKobo: 1_000_000,
    freeOnly: true,
  };

  it("drops one area and keeps the rest", () => {
    expect(withoutChip(all, "area:Lekki")).toEqual({ ...all, areas: ["Ikoyi"] });
  });

  it("drops one category", () => {
    expect(withoutChip(all, "category:nightlife")).toEqual({ ...all, categories: ["music"] });
  });

  it("drops both ends of the date range", () => {
    expect(withoutChip(all, "date")).toEqual({ ...all, dateFrom: undefined, dateTo: undefined });
    expect(withoutChip(all, "date")).not.toHaveProperty("dateFrom");
  });

  it("drops the price cap", () => {
    expect(withoutChip(all, "price")).toEqual({ ...all, maxPriceKobo: undefined });
    expect(withoutChip(all, "price")).not.toHaveProperty("maxPriceKobo");
  });

  it("drops free-only", () => {
    expect(withoutChip(all, "free")).toEqual({ ...all, freeOnly: false });
  });

  it("never changes the filters it was given", () => {
    const copy = structuredClone(all);
    withoutChip(all, "area:Lekki");
    expect(all).toEqual(copy);
  });
});
