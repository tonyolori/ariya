import { describe, expect, it } from "vitest";

import { chipsFor, choicesFor, withChoice, withoutChip, type WireFilters } from "@/lib/search-chips";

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

describe("changing a stop", () => {
  const base: WireFilters = {
    areas: ["Lekki", "Yaba"],
    categories: ["music"],
    maxPriceKobo: 1_000_000,
    freeOnly: false,
    freeText: "chill",
  };
  const now = new Date("2027-01-06T14:00:00Z");

  it("offers the areas and categories the line doesn't have yet", () => {
    const areas = choicesFor(base, "area:Lekki").map((choice) => choice.id);
    expect(areas).not.toContain("Lekki");
    expect(areas).not.toContain("Yaba");
    expect(areas).toContain("Ikeja");
    expect(choicesFor(base, "category:music").map((choice) => choice.id)).not.toContain("music");
  });

  it("offers the day and budget presets, less the current budget", () => {
    expect(choicesFor(base, "date").map((choice) => choice.label)).toEqual([
      "Tonight",
      "Tomorrow",
      "This weekend",
      "Next 7 days",
    ]);
    expect(choicesFor(base, "price").map((choice) => choice.label)).toEqual([
      "Free",
      "Up to ₦5,000",
      "Up to ₦20,000",
      "Up to ₦50,000",
    ]);
    expect(choicesFor(base, "free")).toEqual([]);
  });

  it("swaps an area or category in place and keeps the rest", () => {
    expect(withChoice(base, "area:Lekki", "Ikeja", now)).toEqual({ ...base, areas: ["Ikeja", "Yaba"] });
    expect(withChoice(base, "category:music", "comedy", now).categories).toEqual(["comedy"]);
  });

  it("sets the day range from the preset and the cap from a budget", () => {
    const tomorrow = withChoice(base, "date", "tomorrow", now);
    expect(tomorrow.dateFrom).toBe("2027-01-06T23:00:00.000Z");
    expect(tomorrow.dateTo).toBe("2027-01-07T23:00:00.000Z");
    expect(withChoice(base, "price", "0", now).maxPriceKobo).toBe(0);
  });

  it("ignores a choice it doesn't know", () => {
    expect(withChoice(base, "date", "someday", now)).toBe(base);
    expect(withChoice(base, "price", "-1", now)).toBe(base);
  });
});
