import { describe, expect, it } from "vitest";

import { lagosDayRange, rollForwardWeeks } from "@/lib/time";

/** A Lagos wall-clock time in January 2027: the 4th is a Monday, the 8th a Friday. */
const wat = (day: number, time = "00:00") =>
  new Date(`2027-01-${String(day).padStart(2, "0")}T${time}:00+01:00`);

const range = (from: Date, to: Date) => ({ from, to });
const sundayEnd = (day: number) => new Date(wat(day + 1).getTime() - 1);

describe("lagosDayRange", () => {
  it("tonight at 23:30 WAT is the same Lagos day", () => {
    const now = new Date("2027-01-08T22:30:00Z");
    const { from, to } = lagosDayRange(now, "tonight");
    expect(from.getTime()).toBeLessThanOrEqual(now.getTime());
    expect(to).toEqual(new Date("2027-01-08T23:00:00Z"));
  });

  it("this Friday asked on Friday is today", () => {
    // Asked at midnight, so the whole day is still ahead.
    const { from } = lagosDayRange(wat(8), { weekday: 5 });
    expect(from).toEqual(new Date("2027-01-07T23:00:00Z"));
  });

  it("uses the Lagos date when UTC is still on the day before", () => {
    const now = new Date("2027-01-07T23:30:00Z"); // Fri 00:30 WAT
    expect(lagosDayRange(now, "today")).toEqual(range(now, wat(9)));
  });

  it("today runs from now to the next Lagos midnight", () => {
    expect(lagosDayRange(wat(8, "10:00"), "today")).toEqual(range(wat(8, "10:00"), wat(9)));
  });

  it("tonight starts at 18:00 WAT when asked earlier", () => {
    expect(lagosDayRange(wat(8, "10:00"), "tonight")).toEqual(range(wat(8, "18:00"), wat(9)));
  });

  it("tomorrow is the next full Lagos day, across a year end", () => {
    const now = new Date("2026-12-31T23:30:00+01:00");
    expect(lagosDayRange(now, "tomorrow")).toEqual(range(wat(1), wat(2)));
  });

  it("this_weekend on Wednesday covers Fri 18:00 to Sun end", () => {
    expect(lagosDayRange(wat(6, "12:00"), "this_weekend")).toEqual(
      range(wat(8, "18:00"), sundayEnd(10)),
    );
  });

  it.each([
    ["Friday evening", wat(8, "20:00")],
    ["Saturday", wat(9, "09:00")],
    ["Sunday", wat(10, "23:00")],
  ])("this_weekend asked on %s starts now", (_label, now) => {
    expect(lagosDayRange(now, "this_weekend")).toEqual(range(now, sundayEnd(10)));
  });

  it.each([
    ["Monday", wat(4, "09:00")],
    ["Sunday", wat(10, "23:00")],
  ])("next_weekend asked on %s is the following week's", (_label, now) => {
    expect(lagosDayRange(now, "next_weekend")).toEqual(range(wat(15, "18:00"), sundayEnd(17)));
  });

  it("a later weekday is its whole Lagos day", () => {
    expect(lagosDayRange(wat(8, "10:00"), { weekday: 0 })).toEqual(range(wat(10), wat(11)));
  });

  it("an earlier weekday rolls into next week", () => {
    expect(lagosDayRange(wat(8, "10:00"), { weekday: 4 })).toEqual(range(wat(14), wat(15)));
  });

  it("today's weekday starts now", () => {
    expect(lagosDayRange(wat(8, "10:00"), { weekday: 5 })).toEqual(range(wat(8, "10:00"), wat(9)));
  });
});

describe("rollForwardWeeks", () => {
  const now = wat(6, "12:00");
  const week = 7 * 24 * 60 * 60 * 1000;

  it("keeps weekday", () => {
    const startsAt = new Date(wat(10, "16:00").getTime() - 3 * week); // a Sunday, 3 weeks back
    expect(rollForwardWeeks(startsAt, now, 1)).toEqual(wat(10, "16:00"));
  });

  it("skips to the following week inside the lead time", () => {
    expect(rollForwardWeeks(wat(7, "11:00"), now, 1)).toEqual(wat(14, "11:00"));
  });

  it("leaves a date already far enough ahead", () => {
    expect(rollForwardWeeks(wat(7, "12:00"), now, 1)).toEqual(wat(7, "12:00"));
  });
});
