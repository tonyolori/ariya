import { describe, expect, it } from "vitest";

import { lagosDateKey, lagosDateRange, presetRange } from "@/lib/day-presets";
import type { WireFilters } from "@/lib/search-chips";
import { readSearchState, searchHref } from "@/lib/search-url";

const read = (href: string) => readSearchState(new URL(href, "http://x").searchParams);

const edited: WireFilters = {
  areas: ["Lekki", "Victoria Island"],
  categories: ["music"],
  dateFrom: "2027-01-08T17:00:00.000Z",
  dateTo: "2027-01-08T23:00:00.000Z",
  maxPriceKobo: 1_000_000,
  freeOnly: false,
  freeText: "live music, chill",
};

describe("search state in the address", () => {
  it("a bare query asks for a fresh read, best match first", () => {
    expect(searchHref("comedy in Ikeja")).toBe("/?q=comedy+in+Ikeja");
    expect(read(searchHref("comedy in Ikeja"))).toEqual({ sort: "best" });
  });

  it("round-trips edited stops and the sort", () => {
    const href = searchHref("chill in Lekki", { filters: edited, sort: "price" });
    expect(read(href)).toEqual({ filters: edited, sort: "price" });
  });

  it("keeps an edit that removed every stop, so the sentence isn't read again", () => {
    const cleared: WireFilters = { areas: [], categories: [], freeOnly: false, freeText: "" };
    expect(read(searchHref("x", { filters: cleared }))).toEqual({ filters: cleared, sort: "best" });
  });

  it("keeps a free cap of zero and Free only", () => {
    const free: WireFilters = { areas: [], categories: [], freeOnly: true, freeText: "", maxPriceKobo: 0 };
    expect(read(searchHref("x", { filters: free })).filters).toEqual(free);
  });

  it("drops junk from a hand-edited link", () => {
    const state = read("/?q=x&edited=1&from=soon&max=-5&sort=loudest&area=%20&area=Yaba&area=Yaba");
    expect(state).toEqual({
      sort: "best",
      filters: { areas: ["Yaba"], categories: [], freeOnly: false, freeText: "" },
    });
  });

  it("ignores stops without the edited marker", () => {
    expect(read("/?q=x&area=Lekki")).toEqual({ sort: "best" });
  });
});

describe("day presets", () => {
  // Wednesday 6 January 2027, 15:00 in Lagos.
  const now = new Date("2027-01-06T14:00:00Z");

  it("runs the next seven days from now to the end of the sixth day after today", () => {
    const { from, to } = presetRange("week", now);
    expect(from).toEqual(now);
    expect(to.toISOString()).toBe("2027-01-12T23:00:00.000Z");
  });

  it("uses the day rules for the rest", () => {
    expect(presetRange("tonight", now).from.toISOString()).toBe("2027-01-06T17:00:00.000Z");
    expect(presetRange("this_weekend", now).from.toISOString()).toBe("2027-01-08T17:00:00.000Z");
  });
});

describe("Lagos date keys", () => {
  it("names the Lagos day, which starts an hour before UTC's", () => {
    expect(lagosDateKey(new Date("2027-01-08T22:30:00Z"))).toBe("2027-01-08");
    expect(lagosDateKey(new Date("2027-01-08T23:30:00Z"))).toBe("2027-01-09");
  });

  it("turns a key back into that day, and refuses anything else", () => {
    expect(lagosDateRange("2027-01-08")).toEqual({
      from: new Date("2027-01-07T23:00:00Z"),
      to: new Date("2027-01-08T23:00:00Z"),
    });
    expect(lagosDateRange("2027-02-31")).toBeNull();
    expect(lagosDateRange("tonight")).toBeNull();
    expect(lagosDateRange(undefined)).toBeNull();
  });
});
