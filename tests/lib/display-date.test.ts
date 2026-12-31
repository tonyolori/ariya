import { describe, expect, it } from "vitest";

import { cardDate, lagosDateParts, longDate, relativeDay, timeRange } from "@/lib/display-date";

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
    expect(cardDate("2032-01-01T16:00:00Z", null)).toBe("Thu 1 Jan · 17:00");
    expect(cardDate(new Date("2032-01-01T23:30:00Z"), null)).toBe("Fri 2 Jan · 00:30");
  });
});

describe("longDate and timeRange", () => {
  it("spell the day out and give the hours in Lagos", () => {
    expect(longDate("2032-01-02T19:00:00Z")).toBe("Friday 2 January 2032");
    expect(timeRange("2032-01-02T19:00:00Z", "2032-01-02T23:00:00Z")).toBe("20:00 – 00:00");
  });
});

describe("relativeDay", () => {
  // Thursday 1 January 2032, 15:00 in Lagos.
  const now = new Date("2032-01-01T14:00:00Z");

  it("says Today before 18:00 and Tonight from 18:00, by the Lagos day", () => {
    expect(relativeDay("2032-01-01T16:00:00Z", now)).toBe("Today");
    expect(relativeDay("2032-01-01T17:00:00Z", now)).toBe("Tonight");
    expect(cardDate("2032-01-01T19:00:00Z", now)).toBe("Tonight · 20:00");
  });

  it("says Tomorrow for the next Lagos day, 00:30 included", () => {
    expect(relativeDay("2032-01-01T23:30:00Z", now)).toBe("Tomorrow");
    expect(relativeDay("2032-01-02T22:59:00Z", now)).toBe("Tomorrow");
  });

  it("gives the date from the day after tomorrow", () => {
    expect(relativeDay("2032-01-02T23:00:00Z", now)).toBeNull();
    expect(cardDate("2032-01-02T23:00:00Z", now)).toBe("Sat 3 Jan · 00:00");
  });
});
