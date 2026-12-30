import { describe, expect, it } from "vitest";

import { cardDate, lagosDateParts, longDate, timeRange } from "@/lib/display-date";

describe("lagosDateParts", () => {
  it("reads the date in Lagos time, not UTC", () => {
    // 23:30 UTC on Thursday is 00:30 on Friday in Lagos.
    expect(lagosDateParts("2032-01-01T23:30:00Z")).toEqual({
      weekday: "Fri",
      day: "2",
      month: "Jan",
      time: "00:30",
    });
  });
});

describe("cardDate", () => {
  it("is the short weekday, day, month and 24-hour time in Lagos", () => {
    expect(cardDate("2032-01-01T16:00:00Z")).toBe("Thu 1 Jan · 17:00");
    expect(cardDate(new Date("2032-01-01T23:30:00Z"))).toBe("Fri 2 Jan · 00:30");
  });
});

describe("longDate and timeRange", () => {
  it("spell the day out and give the hours in Lagos", () => {
    expect(longDate("2032-01-02T19:00:00Z")).toBe("Friday 2 January 2032");
    expect(timeRange("2032-01-02T19:00:00Z", "2032-01-02T23:00:00Z")).toBe("20:00 – 00:00");
  });
});
